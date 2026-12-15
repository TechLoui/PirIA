<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try {
    if(($_SERVER['REQUEST_METHOD']??'GET')!=='GET'){header('Allow: GET');http_response_code(405);echo '{"error":"Use a consulta de vagas."}';exit;}
    $source=dirname(__DIR__,2).'/src/';if(!is_file($source.'DayWorkGateway.php'))$source=dirname(__DIR__).'/piria/_app/';
    require_once $source.'DayWorkGateway.php';
    echo json_encode(\PiriTour\DayWorkGateway::request($_GET),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
} catch(Throwable $error){http_response_code(503);echo json_encode(['error'=>'Não foi possível consultar as vagas agora. Tente novamente.'],JSON_UNESCAPED_UNICODE);}
