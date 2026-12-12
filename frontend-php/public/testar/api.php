<?php
declare(strict_types=1);
use PiriTour\AgentTestGateway;
use PiriTour\ChatError;
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('Referrer-Policy: no-referrer');header('X-Content-Type-Options: nosniff');header('X-Robots-Tag: noindex, nofollow');
try {
 $source=dirname(__DIR__,2).'/src/AgentTestGateway.php';if(!is_file($source))$source=dirname(__DIR__).'/piria/_app/AgentTestGateway.php';require_once $source;
 $body=file_get_contents('php://input',false,null,0,AgentTestGateway::MAX_BODY_BYTES+1);if($body===false)throw new RuntimeException('Leitura indisponível.');
 echo json_encode((new AgentTestGateway())->forward($_SERVER,$body),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
}catch(Throwable $e){$known=$e instanceof ChatError;$status=$known?$e->httpStatus:503;http_response_code($status);if(in_array($status,[429,503],true))header('Retry-After: 60');echo json_encode(['error'=>$known?$e->getMessage():'O atendimento está indisponível no momento. Tente novamente.','code'=>$known?$e->publicCode:'AGENT_TEST_UNAVAILABLE'],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);}
