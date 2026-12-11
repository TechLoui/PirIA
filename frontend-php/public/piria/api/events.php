<?php
declare(strict_types=1);
use PiriTour\ChatGateway;
use PiriTour\MetricsGateway;
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try {
 $p=dirname(__DIR__,3).'/src/';if(!is_file($p.'MetricsGateway.php'))$p=dirname(__DIR__).'/_app/';require_once $p.'ChatGateway.php';require_once $p.'MetricsGateway.php';
 if(($_SERVER['REQUEST_METHOD']??'')!=='POST'){http_response_code(405);header('Allow: POST');exit;}
 $origin=ChatGateway::requestOrigin($_SERVER,'POST');
 if(strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json'){http_response_code(415);exit;}
 if((int)($_SERVER['CONTENT_LENGTH']??0)>2048){http_response_code(413);exit;}
 $f=fopen('php://input','rb');$body=$f?stream_get_contents($f,2049):false;if($f)fclose($f);
 if($body===false||strlen($body)>2048){http_response_code(413);exit;}
 $r=MetricsGateway::validate(json_decode($body,true,8,JSON_THROW_ON_ERROR));MetricsGateway::send($r,$origin);http_response_code(204);
}catch(Throwable){http_response_code(400);}
