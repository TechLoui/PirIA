<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
$source=dirname(__DIR__,3).'/src/';if(!is_file($source.'ChatProgressGateway.php'))$source=dirname(__DIR__).'/_app/';
try{
    require_once $source.'ChatGateway.php';require_once $source.'ChatProgressGateway.php';
    if(($_SERVER['REQUEST_METHOD']??'')!=='GET'||$_GET!==[])throw new RuntimeException('Consulta inválida.');
    $origin=\PiriTour\ChatGateway::requestOrigin($_SERVER,'GET');
    $key=$_SERVER['HTTP_X_PIRIA_REQUEST']??'';
    echo json_encode((new \PiriTour\ChatProgressGateway())->request(is_string($key)?$key:'',$origin),JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
}catch(Throwable){http_response_code(503);echo '{"research":{"phase":"waiting"}}';}
