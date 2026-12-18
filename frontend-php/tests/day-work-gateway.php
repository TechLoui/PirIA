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
$data=['token'=>str_repeat('a',43),'personType'=>'pf','document'=>'52998224725','confirmed'=>true];
$reply=DayWorkGateway::confirm($data,function($url,$headers,$body)use($data){
    dwAssert(str_ends_with($url,'/day-work/identity')&&!str_contains($url,$data['document']));
    dwAssert(json_decode($body,true)===$data);
    return ['status'=>200,'body'=>json_encode(['code'=>str_repeat('a',20),'document'=>'PRIVATE'])];
});
dwAssert($reply===['code'=>str_repeat('a',20)]);
try{DayWorkGateway::confirm($data+['phone'=>'1'],fn()=>[]);throw new LogicException('Expected rejection');}catch(InvalidArgumentException $e){dwAssert($e->getCode()===422);}
try{DayWorkGateway::confirm($data,fn()=>['status'=>410]);throw new LogicException('Expected rejection');}catch(InvalidArgumentException $e){dwAssert($e->getCode()===410);}
$filtered=DayWorkGateway::request(['partner'=>'a'],fn()=>['status'=>200,'body'=>json_encode(['jobs'=>[$job+['tenantId'=>'a','hasInterview'=>true,'interview'=>'PRIVATE']]])]);
dwAssert($filtered['jobs'][0]['tenantId']==='a'&&$filtered['jobs'][0]['hasInterview']&&!str_contains(json_encode($filtered),'PRIVATE'));
echo "Day work gateway: passed\n";
