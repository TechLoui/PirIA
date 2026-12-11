<?php
declare(strict_types=1);
require dirname(__DIR__).'/src/MetricsGateway.php';
use PiriTour\MetricsGateway as M;
function check(bool $v,string $m): void {if(!$v)throw new RuntimeException($m);}
function rejects(callable $fn): void {try{$fn();}catch(Throwable){return;}throw new RuntimeException('Invalid event accepted');}
$e=['businessId'=>'tenant-vagafogo','type'=>'profile_view','visit'=>'e718a668-3888-42d7-8320-fa19754ed556'];
foreach([['type'=>'recommendation'],['type'=>'sale'],['businessId'=>'other'],['visit'=>'phone-number'],['phone'=>'62999999999']] as $patch)rejects(fn()=>M::validate(array_replace($e,$patch)));
check(M::send($e,'https://piritur.com.br',function($url,$body,$headers)use($e){check(str_ends_with($url,'/api/piria/events'),'Wrong endpoint');check(json_decode($body,true)===$e,'Unexpected personal data');check(in_array('Origin: https://piritur.com.br',$headers,true),'Missing origin');return 204;}),'Valid event not sent');
echo "Metrics gateway: strict anonymous events, fixed endpoint and no forged recommendations OK\n";
