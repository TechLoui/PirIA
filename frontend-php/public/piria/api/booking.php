<?php
declare(strict_types=1);
use PiriTour\ChatGateway;
use PiriTour\ChatError;
use PiriTour\BookingGateway;
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');header('Referrer-Policy: no-referrer');
try {
    $source=dirname(__DIR__,3).'/src/';if(!is_file($source.'BookingGateway.php'))$source=dirname(__DIR__).'/_app/';
    require_once $source.'ChatGateway.php';require_once $source.'BookingGateway.php';
    $method=$_SERVER['REQUEST_METHOD']??'GET';if(!in_array($method,['GET','POST'],true)){header('Allow: GET, POST');throw new ChatError('METHOD_NOT_ALLOWED',405,'Use o formulário da reserva.');}
    $origin=ChatGateway::requestOrigin($_SERVER,$method);$selection=null;
    if($method==='GET'){if(array_keys($_GET)!==['businessId']||$_GET['businessId']!==BookingGateway::BUSINESS)throw ChatGateway::invalid();}
    else{
        if($_GET!==[]||strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json')throw ChatGateway::invalid();
        if((int)($_SERVER['CONTENT_LENGTH']??0)>12000)throw ChatGateway::tooLarge();
        $stream=fopen('php://input','rb');$body=$stream?stream_get_contents($stream,12001):false;if($stream)fclose($stream);
        if($body===false||strlen($body)>12000)throw ChatGateway::tooLarge();
        $selection=json_decode($body,true,16,JSON_THROW_ON_ERROR);if(!is_array($selection)||array_is_list($selection))throw ChatGateway::invalid();
    }
    echo json_encode(BookingGateway::request($selection,$origin),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
}catch(Throwable $e){http_response_code($e instanceof ChatError?$e->httpStatus:503);echo json_encode(['code'=>$e instanceof ChatError?$e->publicCode:'BOOKING_UNAVAILABLE','error'=>$e instanceof ChatError?$e->getMessage():'Não foi possível consultar a reserva agora. Tente novamente.'],JSON_UNESCAPED_UNICODE);}
