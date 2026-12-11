<?php
declare(strict_types=1);
require dirname(__DIR__).'/src/ChatGateway.php';
use PiriTour\BookingGateway as B;
use PiriTour\ChatError;
function check(bool $value,string $message):void{if(!$value)throw new RuntimeException($message);}
function rejects(callable $fn):void{try{$fn();}catch(Throwable){return;}throw new RuntimeException('Unsafe booking accepted');}
$descriptor=['businessId'=>B::BUSINESS,'confirmationMode'=>'piria_inline','bookingEnabled'=>false,'availabilityQueryAvailable'=>false,'state'=>'awaiting_catalogue','secret'=>'private'];
$safe=B::sanitize($descriptor);check(!isset($safe['secret']),'Private descriptor field leaked');check($safe['bookingEnabled']===false,'Pending gate changed');
check(B::descriptor(['id'=>B::BUSINESS,'category'=>'hospedagem','isPartner'=>false,'booking'=>$descriptor])===null,'Untrusted source accepted');
check(B::descriptor(['id'=>'other','category'=>'hospedagem','isPartner'=>true,'booking'=>$descriptor])===null,'Another business accepted');
$flow=['businessId'=>B::BUSINESS,'id'=>'11111111-2222-4333-8444-555555555555','state'=>'pix_ready','reference'=>'FIXTURE-ONLY','stay'=>['arrival'=>'2026-12-15','departure'=>'2026-12-17','adults'=>2,'kids'=>0,'ages'=>[]],'offer'=>['roomTypeId'=>20,'rateplanId'=>30,'amountCents'=>80000,'currency'=>'BRL','name'=>'Simulação','cancellationPolicy'=>'Condição fictícia','prepaymentPolicy'=>'Condição fictícia'],'paymentReceived'=>false,'pmsBookingId'=>'123','pix'=>str_repeat('0',50),'qrImage'=>'data:image/png;base64,iVBORw0KGgo=','guest'=>['document'=>'private'],'sessionToken'=>str_repeat('a',20).'.'.str_repeat('b',43)];
$safe=B::sanitize($flow);check(!isset($safe['guest']),'Guest data leaked');check($safe['qrImage']===$flow['qrImage'],'Safe QR lost');check($safe['paymentReceived']===false,'Unpaid changed to paid');
$unsafe=B::sanitize(array_replace($flow,['qrImage'=>'https://attacker.example/qr.svg']));check($unsafe['qrImage']===null&&$unsafe['pix']===null,'Remote QR accepted');
foreach([['businessId'=>'other'],['offer'=>array_replace($flow['offer'],['amountCents'=>0])],['state'=>'confirmed'],['paymentReceived'=>'true'],['sessionToken'=>'forged']] as $patch)rejects(fn()=>B::sanitize(array_replace($flow,$patch)));
$calls=0;
B::request(null,'https://piritur.com.br',function($method,$url,$body,$headers)use($descriptor,&$calls){$calls++;check($method==='GET'&&str_contains($url,'/api/piria/booking?businessId='),'Wrong status destination');return ['status'=>200,'body'=>json_encode($descriptor)];});
rejects(fn()=>B::request(['businessId'=>B::BUSINESS,'action'=>'pix','sessionToken'=>'test','confirmPayment'=>true,'amountCents'=>1],'https://piritur.com.br',function()use(&$calls){$calls++;}));check($calls===1,'Invalid input reached upstream');
try{B::request(['businessId'=>B::BUSINESS,'action'=>'quote','stay'=>$flow['stay']],'https://piritur.com.br',fn()=>['status'=>409,'body'=>json_encode(['code'=>'SERRA_BOOKING_NOT_READY','error'=>'untrusted private body'])]);throw new RuntimeException('Pending accepted');}catch(ChatError $e){check($e->publicCode==='SERRA_BOOKING_NOT_READY'&&$e->httpStatus===409&&!str_contains($e->getMessage(),'private'),'Pending error not sanitized');}
echo "Booking gateway: 15 checks passed; zero external requests\n";
