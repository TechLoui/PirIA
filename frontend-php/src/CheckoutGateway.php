<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__.'/BackendConfig.php';
final class CheckoutGateway
{
    public const BUSINESS='diretorio-pousada-serra-do-jua';
    public static function validate(array $raw): array
    {
        $keys=['businessId','arrival','departure','adults','kids','ages'];
        if(count($raw)!==6||array_diff(array_keys($raw),$keys))throw new \RuntimeException('Confira os dados da estadia.');
        foreach($keys as $key)if(!is_string($raw[$key]??null)||strlen($raw[$key])>160)throw new \RuntimeException('Confira os dados da estadia.');
        if($raw['businessId']!==self::BUSINESS||$raw['adults']!=='1'||$raw['kids']!=='0'||$raw['ages']!=='[]')throw new \RuntimeException('O ensaio está disponível para um adulto, sem crianças.');
        foreach(['arrival','departure'] as $key){$date=\DateTimeImmutable::createFromFormat('!Y-m-d',$raw[$key]);if(!$date||$date->format('Y-m-d')!==$raw[$key])throw new \RuntimeException('Confira as datas.');}
        if($raw['departure']<=$raw['arrival'])throw new \RuntimeException('A saída deve ser depois da entrada.');
        return $raw;
    }
    public static function destination(array $raw,?callable $transport=null): string
    {
        $params=self::validate($raw);$endpoint=BackendConfig::endpoint('/api/piria/checkout/start');$url=$endpoint.'?'.http_build_query($params,'','&',PHP_QUERY_RFC3986);
        $headers=array_merge(['Accept: application/json','User-Agent: PiriTur-Checkout/1.0'],BackendConfig::headers());
        if($transport)$response=$transport($url,$headers);
        else{
            $context=stream_context_create(['http'=>['method'=>'GET','header'=>implode("\r\n",$headers)."\r\n",'follow_location'=>0,'max_redirects'=>0,'ignore_errors'=>true,'timeout'=>8],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false]]);
            $stream=@fopen($url,'rb',false,$context);if(!$stream)throw new \RuntimeException('A reserva não está disponível agora.');
            try{$body=stream_get_contents($stream,16385);$meta=stream_get_meta_data($stream);$status=0;foreach($meta['wrapper_data']??[] as $header)if(preg_match('~^HTTP/\S+\s+(\d{3})~',$header,$match))$status=(int)$match[1];if($body===false||strlen($body)>16384||$meta['timed_out'])throw new \RuntimeException('A consulta demorou para responder.');$response=['status'=>$status,'body'=>$body];}finally{fclose($stream);}
        }
        if(($response['status']??0)!==200||!is_string($response['body']??null)||strlen($response['body'])>16384)throw new \RuntimeException('A reserva não está disponível agora.');
        $data=json_decode($response['body'],true,16,JSON_THROW_ON_ERROR);$destination=$data['url']??'';
        if(!is_string($destination)||!preg_match('~\Ahttps://serra-do-ju-production\.up\.railway\.app/reserva-piria\.html#ticket=([A-Za-z0-9_-]{20,1300})\.([A-Za-z0-9_-]{43})\z~D',$destination,$match))throw new \RuntimeException('A reserva não está disponível agora.');
        $claims=json_decode(base64_decode(strtr($match[1],'-_','+/'),true),true,16,JSON_THROW_ON_ERROR);
        $stay=$claims['stay']??[];$expected=['arrival'=>$params['arrival'],'departure'=>$params['departure'],'adults'=>1,'kids'=>0,'ages'=>[]];
        if(($claims['v']??0)!==1||($claims['aud']??'')!=='serra-piria'||$stay!==$expected||!is_int($claims['expiresAt']??null)||$claims['expiresAt']<=time()*1000||$claims['expiresAt']>(time()+305)*1000)throw new \RuntimeException('O acesso à reserva expirou.');
        return $destination;
    }
}
