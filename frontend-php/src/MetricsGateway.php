<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__.'/BackendConfig.php';
final class MetricsGateway
{
 public static function validate(mixed $r): array {
  if(!is_array($r)||array_diff(array_keys($r),['businessId','type','visit'])||count($r)!==3||!is_string($r['businessId']??null)||!preg_match('/^tenant-[A-Za-z0-9_-]{1,110}$/D',$r['businessId'])||!in_array($r['type']??'', ['profile_view','website_click','instagram_click','whatsapp_click','map_click','checkout_click'],true)||!is_string($r['visit']??null)||!preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iD',$r['visit'])) throw new \RuntimeException('Interação inválida.');
  return array_intersect_key($r,array_flip(['businessId','type','visit']));
 }
 public static function send(array $r,string $origin,?callable $transport=null): bool {
  $r=self::validate($r);$url=BackendConfig::endpoint('/api/piria/events');$headers=array_merge(['Accept: application/json','Content-Type: application/json','Origin: '.(BackendConfig::bridgeKey()!==''?BackendConfig::publicOrigin():$origin)],BackendConfig::headers());
  $body=json_encode($r,JSON_THROW_ON_ERROR);
  if($transport)return $transport($url,$body,$headers)===204;
  if(!function_exists('curl_init'))return false;
  $h=curl_init($url);$received=0;
  curl_setopt_array($h,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>$headers,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_MAXREDIRS=>0,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_CONNECTTIMEOUT_MS=>1500,CURLOPT_TIMEOUT_MS=>2500,CURLOPT_WRITEFUNCTION=>static function($h,$chunk)use(&$received){$received+=strlen($chunk);return $received>4096?0:strlen($chunk);}]);
  try{return curl_exec($h)!==false&&curl_getinfo($h,CURLINFO_RESPONSE_CODE)===204;}finally{curl_close($h);}
 }
}
