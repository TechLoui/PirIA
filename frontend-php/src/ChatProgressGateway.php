<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__.'/BackendConfig.php';
/** A phase-only, same-origin capability lookup; no transcript in this endpoint. */
final class ChatProgressGateway
{
    public function request(string $key,string $origin,?callable $transport=null): array
    {
        if(!preg_match('/^web_[a-f0-9]{32}$/D',$key)||!in_array($origin,BackendConfig::allowedOrigins(),true))throw new \RuntimeException('Consulta inválida.');
        $path='/api/piria/chat-progress';$url=BackendConfig::endpoint($path);
        $read=$transport??static function(string $url,array $headers):array{
            if(!function_exists('curl_init'))throw new \RuntimeException('Consulta indisponível.');
            $body='';$curl=curl_init($url);curl_setopt_array($curl,[CURLOPT_HTTPHEADER=>$headers,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>4,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_WRITEFUNCTION=>static function($handle,string $chunk)use(&$body):int{if(strlen($body)+strlen($chunk)>4096)return 0;$body.=$chunk;return strlen($chunk);}]);
            try{if(curl_exec($curl)===false)throw new \RuntimeException('Consulta indisponível.');return ['status'=>(int)curl_getinfo($curl,CURLINFO_RESPONSE_CODE),'body'=>$body,'type'=>(string)curl_getinfo($curl,CURLINFO_CONTENT_TYPE)];}finally{curl_close($curl);}
        };
        $response=$read($url,array_merge(['Accept: application/json','Origin: '.BackendConfig::publicOrigin(),'X-Piria-Request: '.$key],BackendConfig::headers()));
        if(($response['status']??0)!==200||!is_string($response['body']??null)||strlen($response['body'])>4096||!preg_match('~^application/json(?:\s*;|$)~i',$response['type']??''))throw new \RuntimeException('Consulta indisponível.');
        $data=json_decode($response['body'],true,8,JSON_THROW_ON_ERROR);$value=$data['research']??null;
        if(!is_array($value)||!in_array($value['phase']??null,['waiting','searching','ready','not_found','unavailable','reused'],true))throw new \RuntimeException('Consulta indisponível.');
        $safe=['phase'=>$value['phase']];
        if(isset($value['startedAt'])){if(!is_string($value['startedAt'])||!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/D',$value['startedAt']))throw new \RuntimeException('Consulta indisponível.');$safe['startedAt']=$value['startedAt'];}
        if(isset($value['elapsedMs'])){if(!is_int($value['elapsedMs'])||$value['elapsedMs']<0||$value['elapsedMs']>60000)throw new \RuntimeException('Consulta indisponível.');$safe['elapsedMs']=$value['elapsedMs'];}
        return ['research'=>$safe];
    }
}
