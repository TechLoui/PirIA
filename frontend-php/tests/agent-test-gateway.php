<?php
declare(strict_types=1);
require_once dirname(__DIR__).'/src/AgentTestGateway.php';
use PiriTour\AgentTestGateway;
use PiriTour\ChatError;
function check(bool $test,string $message):void{if(!$test)throw new RuntimeException($message);}
function reject(callable $fn,int $status):void{try{$fn();}catch(ChatError $e){check($e->httpStatus===$status,'Status incorreto');return;}throw new RuntimeException('Solicitação inválida aceita');}
$token=str_repeat('a',60).'.'.str_repeat('b',43);$server=['REQUEST_METHOD'=>'GET','HTTP_HOST'=>'piritur.com.br','HTTPS'=>'on','HTTP_X_AGENT_TEST_TOKEN'=>$token,'HTTP_COOKIE'=>'__Host-nagabot_session=private-admin'];$calls=[];
$response=['status'=>200,'type'=>'application/json','body'=>json_encode(['name'=>'Vila Rica','bookingAvailable'=>true,'photos'=>[['url'=>'https://piritur.com.br/own.webp','caption'=>'Piscina']],'privateBriefing'=>'PRIVATE','credentials'=>'PRIVATE'])];
$gateway=new AgentTestGateway(function($method,$url,$body,$headers,$limit)use(&$calls,&$response){$calls[]=compact('method','url','body','headers','limit');return $response;});
$value=$gateway->forward($server,'');check($value['name']==='Vila Rica'&&count($value['photos'])===1,'Metadados não retornaram');check(!str_contains(json_encode($value),'PRIVATE'),'Dados privados expostos');check(!str_contains(implode('\n',$calls[0]['headers']),'Cookie:'),'Cookie administrativo encaminhado');check(str_ends_with($calls[0]['url'],'/api/piria/agent-test'),'Endpoint arbitrário');
reject(fn()=>$gateway->forward([...$server,'HTTP_X_AGENT_TEST_TOKEN'=>'bad'],''),404);reject(fn()=>$gateway->forward([...$server,'QUERY_STRING'=>'tenantId=other'],''),422);reject(fn()=>$gateway->forward([...$server,'HTTP_ORIGIN'=>'https://evil.test'],''),403);
$post=[...$server,'REQUEST_METHOD'=>'POST','HTTP_ORIGIN'=>'https://piritur.com.br','CONTENT_TYPE'=>'application/json'];
reject(fn()=>$gateway->forward($post,json_encode(['action'=>'message','tenantId'=>'other'])),422);reject(fn()=>$gateway->forward($post,str_repeat('x',17000)),422);check(count($calls)===1,'Solicitações rejeitadas chegaram ao backend');
$response['body']=json_encode(['reply'=>'Olá','requestId'=>'one','privateBriefing'=>'PRIVATE']);$value=$gateway->forward($post,json_encode(['action'=>'message','message'=>'Oi','history'=>[],'requestId'=>'one']));check($value===['reply'=>'Olá','requestId'=>'one'],'Resposta do chat não filtrada');
$response['status']=404;reject(fn()=>$gateway->forward($server,''),404);$response['status']=429;reject(fn()=>$gateway->forward($server,''),429);
echo "Agent test gateway: escopo, origem, limites, cookies e respostas OK.\n";
