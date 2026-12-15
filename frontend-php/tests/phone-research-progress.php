<?php
declare(strict_types=1);
require_once dirname(__DIR__).'/src/RegistrationGateway.php';require_once dirname(__DIR__).'/src/ChatGateway.php';require_once dirname(__DIR__).'/src/ChatProgressGateway.php';
function ensure(bool $condition,string $message):void{if(!$condition)throw new RuntimeException($message);}
$token=rtrim(strtr(base64_encode(str_repeat('a',32)),'+/','-_'),'=');$key='web_'.str_repeat('a',32);$origin='https://piritur.com.br';
$gateway=new \PiriTour\RegistrationGateway(transport:static function($method,$url,$bearer,$body)use($token):array{
    ensure($method==='POST'&&$bearer===$token,'Token ou método incorreto.');$payload=json_decode($body,true,8,JSON_THROW_ON_ERROR);ensure($payload['action']==='verify_code'&&$payload['code']==='123456','Código não chegou ao endpoint fixo.');
    return ['status'=>200,'type'=>'application/json','body'=>json_encode(['verification'=>['status'=>'verified','phoneMasked'=>'+5562 ••••• 0011','expiresAt'=>'2026-12-14T18:00:00.000Z','resendAt'=>'2026-12-14T17:30:00.000Z','code'=>'must-not-leak'],'secret'=>'must-not-leak'])];
});
$verified=$gateway->request('POST',$token,['action'=>'verify_code','phone'=>'5562999990011','code'=>'123456'],$origin);ensure($verified['verification']['status']==='verified'&&!str_contains(json_encode($verified),'must-not-leak'),'OTP vazou dados privados.');
try{$gateway->request('POST',$token,['action'=>'verify_code','phone'=>'5562999990011','code'=>'12345'],$origin);throw new RuntimeException('Código curto aceito.');}catch(\PiriTour\RegistrationError $error){ensure($error->httpStatus===422,'Código curto retornou status incorreto.');}
$progress=(new \PiriTour\ChatProgressGateway())->request($key,$origin,static function($url,$headers):array{ensure(str_ends_with($url,'/api/piria/chat-progress'),'Destino aberto.');return ['status'=>200,'type'=>'application/json','body'=>json_encode(['research'=>['phase'=>'searching','startedAt'=>'2026-12-14T17:30:00.000Z','elapsedMs'=>500,'question'=>'private-question'],'phone'=>'private-phone'])];});
ensure($progress['research']['phase']==='searching'&&!str_contains(json_encode($progress),'private'),'O progresso expôs conteúdo da conversa.');
ensure(\PiriTour\ChatGateway::validatePayload(['message'=>'História de Piri','requestId'=>$key])['requestId']===$key,'Chave de progresso válida foi descartada.');
try{\PiriTour\ChatGateway::validatePayload(['message'=>'História de Piri','requestId'=>'guess']);throw new RuntimeException('Chave enumerável aceita.');}catch(\PiriTour\ChatError $error){ensure($error->httpStatus===422,'Chave inválida retornou status incorreto.');}
echo json_encode(['tests'=>5,'passed'=>5,'externalRequests'=>0],JSON_PRETTY_PRINT).PHP_EOL;
