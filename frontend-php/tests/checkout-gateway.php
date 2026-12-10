<?php
declare(strict_types=1);
require dirname(__DIR__).'/src/CheckoutGateway.php';
require dirname(__DIR__).'/src/ChatGateway.php';
use PiriTour\CheckoutGateway;
use PiriTour\ChatGateway;
function expect(bool $ok,string $message):void{if(!$ok)throw new RuntimeException($message);}
function rejects(callable $work):void{try{$work();}catch(Throwable){return;}throw new RuntimeException('Entrada insegura foi aceita.');}
$params=['businessId'=>CheckoutGateway::BUSINESS,'arrival'=>'2026-12-12','departure'=>'2026-12-13','adults'=>'1','kids'=>'0','ages'=>'[]'];$stay=['arrival'=>'2026-12-12','departure'=>'2026-12-13','adults'=>1,'kids'=>0,'ages'=>[]];
$claims=['v'=>1,'nonce'=>'01a2674d-a232-4fa5-942d-1c9c460a1c04','aud'=>'serra-piria','stay'=>$stay,'issuedAt'=>time()*1000,'expiresAt'=>(time()+120)*1000];
$url=static fn(array $value):string=>'https://serra-do-ju-production.up.railway.app/reserva-piria.html#ticket='.rtrim(strtr(base64_encode(json_encode($value)),'+/','-_'),'=').'.'.str_repeat('a',43);
$transport=static fn(string $url):array=>['status'=>200,'body'=>json_encode(['url'=>$url])];
$destination=CheckoutGateway::destination($params,static fn()=> $transport($url($claims)));expect($destination===$url($claims),'Destino válido perdeu a estadia.');
foreach([['businessId'=>'another-property'],['adults'=>'2'],['kids'=>'1','ages'=>'[4]'],['arrival'=>['2026-12-12']],['departure'=>'2026-02-30'],['returnUrl'=>'https://attacker.test']]as$patch)rejects(static fn()=>CheckoutGateway::destination(array_replace($params,$patch),static fn()=> $transport($url($claims))));
rejects(static fn()=>CheckoutGateway::destination($params,static fn()=> $transport('https://attacker.test/checkout')));
rejects(static fn()=>CheckoutGateway::destination($params,static fn()=> $transport($url(array_replace($claims,['stay'=>array_replace($stay,['adults'=>2])])))));
rejects(static fn()=>CheckoutGateway::destination($params,static fn()=> $transport($url(array_replace($claims,['expiresAt'=>time()*1000-1])))));
$method=new ReflectionMethod(ChatGateway::class,'publicSource');
$source=['id'=>CheckoutGateway::BUSINESS,'name'=>'Serra do Juá','category'=>'hospedagem','isPartner'=>false,'booking'=>['trustedExternalCheckout'=>true,'testOnly'=>true,'confirmationMode'=>'external_motor','availabilityQueryAvailable'=>true,'reservationUrl'=>'https://piritur.com.br/piria/reservar/?businessId='.CheckoutGateway::BUSINESS]];
$safe=$method->invoke(null,$source);expect(isset($safe['booking'])&&!$safe['isPartner'],'O checkout conferiu parceria comercial.');
$source['booking']['reservationUrl']='https://attacker.artaxnet.com/checkout';expect(!isset($method->invoke(null,$source)['booking']),'Marcador externo autorizou outro motor.');
echo json_encode(['tests'=>12,'passed'=>12,'externalRequests'=>0]).PHP_EOL;
