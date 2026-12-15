<?php
declare(strict_types=1);
require_once __DIR__.'/../src/DayWorkGateway.php';
use PiriTour\DayWorkGateway;
function dwAssert(bool $ok):void{if(!$ok)throw new RuntimeException('Day work gateway failed.');}
$job=['id'=>'example','businessName'=>'Empresa fictícia','role'=>'limpeza','date'=>'2026-12-20','startTime'=>'08:00','endTime'=>'16:00','shift'=>'integral','area'=>'centro','location'=>'Centro','description'=>'Atividades fictícias.','amountCents'=>15000,'slots'=>1,'remaining'=>1,'status'=>'open','sealedContact'=>'PRIVATE','applications'=>[['phone'=>'PRIVATE']]];
$result=DayWorkGateway::request([],fn()=>['status'=>200,'body'=>json_encode(['jobs'=>[$job],'nextCursor'=>null])]);
dwAssert(count($result['jobs'])===1);dwAssert(!str_contains(json_encode($result),'PRIVATE'));
try{DayWorkGateway::request(['phone'=>'62999990000'],fn()=>[]);throw new LogicException('Expected rejection');}catch(RuntimeException $e){dwAssert(!$e instanceof LogicException);}
try{DayWorkGateway::request([],fn()=>['status'=>200,'body'=>json_encode(['jobs'=>[array_merge($job,['role'=>'other'])]])]);throw new LogicException('Expected rejection');}catch(RuntimeException $e){dwAssert(!$e instanceof LogicException);}
echo "Day work read-only gateway: passed\n";
