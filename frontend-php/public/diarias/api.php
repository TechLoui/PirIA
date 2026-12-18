<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try {
    $method=$_SERVER['REQUEST_METHOD']??'GET';
    if(!in_array($method,['GET','POST'],true)){header('Allow: GET, POST');http_response_code(405);echo '{"error":"Use a consulta de vagas."}';exit;}
    $source=dirname(__DIR__,2).'/src/';if(!is_file($source.'DayWorkGateway.php'))$source=dirname(__DIR__).'/piria/_app/';
    require_once $source.'DayWorkGateway.php';
    if($method==='POST'){
        if($_GET||strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json'||($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin')!=='same-origin'){
            http_response_code(403);echo '{"error":"Solicitação inválida."}';exit;
        }
        $body=file_get_contents('php://input',false,null,0,2049);
        $data=strlen($body)<=2048?json_decode($body,true,5):null;
        if(!is_array($data))throw new InvalidArgumentException('Confira os dados.',422);
        echo json_encode(\PiriTour\DayWorkGateway::confirm($data),JSON_THROW_ON_ERROR);exit;
    }
    echo json_encode(\PiriTour\DayWorkGateway::request($_GET),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
 } catch(InvalidArgumentException $error){http_response_code($error->getCode()===410?410:422);echo json_encode(['error'=>$error->getMessage()]);
} catch(Throwable $error){http_response_code(503);echo json_encode(['error'=>'Não foi possível consultar as vagas agora. Tente novamente.'],JSON_UNESCAPED_UNICODE);}
