<?php
declare(strict_types=1);
use PiriTour\ChatGateway;
use PiriTour\ChatError;
use PiriTour\ExperienceGateway;
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try {
    $source=dirname(__DIR__,3).'/src/'; if(!is_file($source.'ExperienceGateway.php')) $source=dirname(__DIR__).'/_app/';
    require_once $source.'ChatGateway.php'; require_once $source.'ExperienceGateway.php';
    $method=$_SERVER['REQUEST_METHOD']??'GET';
    if(!in_array($method,['GET','POST'],true)) { header('Allow: GET, POST'); throw new ChatError('METHOD_NOT_ALLOWED',405,'Use o formulário de experiências.'); }
    $origin=ChatGateway::requestOrigin($_SERVER,$method); $selection=null;
    if($method==='GET') { if(array_keys($_GET)!==['businessId']||$_GET['businessId']!==ExperienceGateway::BUSINESS) throw ChatGateway::invalid(); }
    else {
        if($_GET!==[]||strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json') throw ChatGateway::invalid();
        if((int)($_SERVER['CONTENT_LENGTH']??0)>12000) throw ChatGateway::tooLarge();
        $stream=fopen('php://input','rb'); $body=$stream?stream_get_contents($stream,12001):false; if($stream) fclose($stream);
        if($body===false||strlen($body)>12000) throw ChatGateway::tooLarge();
        $selection=json_decode($body,true,16,JSON_THROW_ON_ERROR); if(!is_array($selection)||array_is_list($selection)) throw ChatGateway::invalid();
    }
    echo json_encode(ExperienceGateway::request($selection,$origin),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
} catch(Throwable $e) {
    http_response_code($e instanceof ChatError?$e->httpStatus:503);
    echo json_encode(['error'=>$e instanceof ChatError?$e->getMessage():'Não foi possível consultar a Vagafogo agora. Tente novamente ou abra o checkout oficial.'],JSON_UNESCAPED_UNICODE);
}
