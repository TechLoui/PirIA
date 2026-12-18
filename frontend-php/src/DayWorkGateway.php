<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__.'/BackendConfig.php';

/** Public vacancy list and one-time document check. No phone-based impersonation. */
final class DayWorkGateway
{
    public static function confirm(array $data, ?callable $transport=null): array
    {
        if(array_diff(array_keys($data),['token','personType','confirmed','document']) ||
           ($data['confirmed']??false)!==true || !is_string($data['token']??null) || !preg_match('/^[\w-]{43}$/D',$data['token']) ||
           !in_array($data['personType']??null,['pf','pj'],true) || !is_string($data['document']??null) || strlen($data['document'])>32)
            throw new \InvalidArgumentException('Revise seu documento e confirme os dados.',422);
        $url=BackendConfig::endpoint('/api/piria/day-work/identity');
        $headers=array_merge(['Content-Type: application/json','Accept: application/json'],BackendConfig::headers());
        $body=json_encode($data,JSON_THROW_ON_ERROR);
        if($transport)$response=$transport($url,$headers,$body);
        else {
            $ctx=stream_context_create(['http'=>['method'=>'POST','content'=>$body,'header'=>implode("\r\n",$headers)."\r\n",
              'follow_location'=>0,'max_redirects'=>0,'ignore_errors'=>true,'timeout'=>12],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true]]);
            $bytes=@file_get_contents($url,false,$ctx,0,2049);
            $status=0;
            foreach($http_response_header??[] as $h)if(preg_match('~^HTTP/\S+\s+(\d{3})~',$h,$m))$status=(int)$m[1];
            $response=['status'=>$status,'body'=>$bytes];
        }
        if($response['status']===410)throw new \InvalidArgumentException('Link vencido ou já utilizado. Envie NOVO LINK à PirIA.',410);
        if($response['status']===422)throw new \InvalidArgumentException('Confira o tipo e os dígitos do documento.',422);
        if($response['status']!==200||!is_string($response['body'])||strlen($response['body'])>2048)throw new \RuntimeException();
        $code=json_decode($response['body'],true,4,JSON_THROW_ON_ERROR)['code']??null;
        if(!is_string($code)||!preg_match('/^[a-f0-9]{20}$/D',$code))throw new \RuntimeException();
        return ['code'=>$code];
    }

    public static function request(array $query, ?callable $transport=null): array
    {
        if(array_diff(array_keys($query),['cursor','role','area','partner'])) throw new \RuntimeException('Filtros inválidos.');
        foreach($query as $value) if(!is_string($value)||!preg_match('/^[A-Za-z0-9_-]{0,128}$/D',$value)) throw new \RuntimeException('Filtros inválidos.');
        $url=BackendConfig::endpoint('/api/piria/day-work').($query?'?'.http_build_query($query):'');
        $headers=array_merge(['Accept: application/json'],BackendConfig::headers());
        if($transport) $response=$transport($url,$headers);
        else {
            $ctx=stream_context_create(['http'=>['header'=>implode("\r\n",$headers)."\r\n",'follow_location'=>0,'max_redirects'=>0,'ignore_errors'=>true,'timeout'=>12],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true]]);
            $stream=@fopen($url,'rb',false,$ctx);if(!$stream)throw new \RuntimeException('Consulta indisponível.');
            try{$bytes=stream_get_contents($stream,262145);$meta=stream_get_meta_data($stream);$status=0;foreach($meta['wrapper_data']??[] as $h)if(preg_match('~^HTTP/\S+\s+(\d{3})~',$h,$m))$status=(int)$m[1];$response=['status'=>$status,'body'=>$bytes];if($meta['timed_out'])throw new \RuntimeException('Tempo de consulta excedido.');}finally{fclose($stream);}
        }
        if(($response['status']??0)!==200||!is_string($response['body']??null)||strlen($response['body'])>262144)throw new \RuntimeException('Consulta indisponível.');
        $data=json_decode($response['body'],true,24,JSON_THROW_ON_ERROR);
        if(!is_array($data['jobs']??null)||count($data['jobs'])>30)throw new \RuntimeException('Resposta inválida.');
        $jobs=[];
        foreach($data['jobs'] as $row){
            if(!is_array($row)||!preg_match('/^[A-Za-z0-9_-]{1,128}$/D',$row['id']??'')||!in_array($row['role']??'', ['limpeza','camareira','cozinha','garcom','recepcao','jardinagem','manutencao','eventos','gerais'],true)||!in_array($row['area']??'',['centro','urbana','rural'],true)||($row['status']??'')!=='open')throw new \RuntimeException('Vaga inválida.');
            $safe=[];
            foreach(['id','businessName','role','date','startTime','endTime','shift','area','location','description'] as $key){$v=$row[$key]??null;if(!is_string($v)||strlen($v)>2800||preg_match('/[\x00-\x1f\x7f]/',$v))throw new \RuntimeException('Vaga inválida.');$safe[$key]=$v;}
            foreach(['amountCents','slots','remaining'] as $key){if(!is_int($row[$key]??null)||$row[$key]<0||$row[$key]>1000000)throw new \RuntimeException('Vaga inválida.');$safe[$key]=$row[$key];}
            $safe['hasInterview']=($row['hasInterview']??false)===true;
            if(isset($row['tenantId']) && is_string($row['tenantId']) && preg_match('/^[A-Za-z0-9_-]{1,128}$/D',$row['tenantId'])) $safe['tenantId']=$row['tenantId'];
            $jobs[]=$safe;
        }
        $cursor=$data['nextCursor']??null;if($cursor!==null&&(!is_string($cursor)||!preg_match('/^[A-Za-z0-9_-]{1,128}$/D',$cursor)))throw new \RuntimeException('Página inválida.');
        return ['jobs'=>$jobs,'nextCursor'=>$cursor];
    }
}
