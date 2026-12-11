<?php
declare(strict_types=1);
require dirname(__DIR__).'/src/ExperienceGateway.php';
use PiriTour\ExperienceGateway as E;
function check(bool $v,string $m): void { if(!$v) throw new RuntimeException($m); }
function rejects(callable $f): void { try { $f(); } catch(Throwable) { return; } throw new RuntimeException('Invalid quote accepted'); }
$q=['businessId'=>E::BUSINESS,'provider'=>'vagafogo','name'=>'Vagafogo','currency'=>'BRL','checkedAt'=>'2026-12-10T15:00:00.000Z','expiresAt'=>'2026-12-10T15:00:30.000Z','offer'=>['id'=>'combo1','type'=>'combo','name'=>'Brunch + Trilha'],'date'=>'2026-12-12','time'=>'11:00','participants'=>['adult'=>2,'baby'=>1],'ages'=>['baby'=>[0]],'count'=>3,'totalCents'=>32000,'available'=>true,'times'=>['11:00'],'checkoutUrl'=>'https://attacker.example/pay','secret'=>'hidden','notice'=>'Condições no checkout.'];
$safe=E::sanitize($q,true,'piria');
check(!isset($safe['secret']),'Private field leaked');
check(str_starts_with($safe['checkoutUrl'],'https://vagafogo.com.br/reservar?'),'Fixed checkout required');
parse_str(parse_url($safe['checkoutUrl'],PHP_URL_QUERY),$params);check($params['combo']==='combo1'&&json_decode($params['idades'],true)['baby']===[0]&&$params['utm_source']==='piria','Party prefill lost');
foreach([['businessId'=>'other'],['provider'=>'other'],['totalCents'=>-1],['count'=>1],['time'=>'30:00'],['date'=>'2026-02-31'],['ages'=>['baby'=>[200]]],['expiresAt'=>'2026-12-10T15:05:00.000Z']] as $patch) rejects(fn()=>E::sanitize(array_replace($q,$patch),true));
check(!isset(E::sanitize(array_replace($q,['available'=>false]),true)['checkoutUrl']),'Unavailable quote has link');
$b=['id'=>E::BUSINESS,'category'=>'passeios','isPartner'=>true,'website'=>'https://vagafogo.com.br/','experienceBooking'=>['provider'=>'vagafogo','businessId'=>E::BUSINESS,'catalogueAvailable'=>true,'confirmationMode'=>'external_checkout']];
check(E::descriptor($b)!==null,'Partner descriptor missing');
check(E::descriptor(array_replace($b,['isPartner'=>false]))===null,'Untrusted partner accepted');
$selection=['businessId'=>E::BUSINESS,'offerId'=>'combo1','offerType'=>'combo','date'=>'2026-12-12','participants'=>['adult'=>2],'ages'=>[]];
E::request($selection,'https://piritur.com.br',function($method,$url,$body,$headers)use($q){check($method==='POST'&&str_ends_with($url,'/api/piria/experiences/quote'),'Wrong endpoint');check(json_decode($body)->ages instanceof stdClass,'Empty ages must remain an object');return ['status'=>200,'body'=>json_encode($q)];});
$withIcon=array_replace($q,['offer'=>array_replace($q['offer'],['iconUrl'=>'https://vagafogo.com.br/icons/reservas/combo-brunch-trilha.png','emoji'=>''])]);
check(E::sanitize($withIcon,true)['offer']['iconUrl']===$withIcon['offer']['iconUrl'],'Official experience icon was dropped');
$withIcon['offer']['iconUrl']='https://attacker.example/icon.png';check(E::sanitize($withIcon,true)['offer']['iconUrl']==='','Foreign experience icon accepted');
echo "Experience gateway: fixed checkout, party/ages, prices, expiry and public projection OK\n";
