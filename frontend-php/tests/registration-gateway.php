<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/RegistrationGateway.php';
require_once dirname(__DIR__) . '/src/ChatGateway.php';
use PiriTour\RegistrationError;
use PiriTour\RegistrationGateway;

$tests = 0;
function check(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function reject(callable $action, int $status, ?string $code = null): void {
    try { $action(); }
    catch (RegistrationError $error) {
        check($error->httpStatus === $status, 'Status inesperado: ' . $error->httpStatus);
        if ($code !== null) check($error->publicCode === $code, 'Código inesperado: ' . $error->publicCode);
        return;
    }
    throw new RuntimeException('Entrada inválida foi aceita.');
}
function invitation(array $changes = []): array {
    return array_replace(['id'=>str_repeat('a',64),'businessName'=>'Pousada de Teste','status'=>'invited','expiresAt'=>'2026-12-20T12:00:00.000Z'], $changes);
}
function policy(array $changes = []): array {
    return array_replace(['currency'=>'BRL','billingInterval'=>'monthly','generalAmountCents'=>6000,'personAmountCents'=>3000,'introductoryMonths'=>12,'clickBillingEnabled'=>false], $changes);
}
function publicResult(array $changes = []): array {
    return array_replace(['invitation'=>invitation(),'commercialPolicy'=>policy(),'categories'=>[['id'=>'hospedagem','label'=>'Pousadas e hotéis'],['id'=>'gastronomia','label'=>'Restaurantes e cafés']]], $changes);
}
function response(array $data, int $status = 200): array {
    return ['status'=>$status,'type'=>'application/json; charset=utf-8','body'=>json_encode($data,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)];
}
function payload(array $changes = []): array {
    return array_replace(['businessName'=>'Pousada de Teste','personType'=>'pj','legalName'=>'Empresa de Teste','document'=>'12.345.678/0001-95','contactName'=>'Pessoa de Teste','email'=>'qa@example.test','phone'=>'62999999999','billingAddress'=>['street'=>'Rua de Teste','number'=>'10','district'=>'Centro','city'=>'Pirenópolis','state'=>'GO','zipcode'=>'72980000','complement'=>''],'businessCategory'=>'hospedagem','summary'=>'Apresentação de teste.','website'=>'','instagram'=>'','acceptedPrivacy'=>true], $changes);
}
$token = rtrim(strtr(base64_encode(str_repeat("\0",32)), '+/', '-_'), '=');

// Neither explicit URLs nor environment values can make this gateway a generic proxy.
foreach (['https://evil.example/api/piria/registration',RegistrationGateway::ENDPOINT.'?token=secret',RegistrationGateway::ENDPOINT.'/admin','https://user:password@nagabot-production.up.railway.app/api/piria/registration','http://localhost:8093/api/piria/registration',RegistrationGateway::LOCAL_ENDPOINT.'?url=evil'] as $endpoint) reject(static fn()=>new RegistrationGateway($endpoint,static fn()=>throw new RuntimeException('must-not-run')),503);
$previous = getenv('PIRITUR_REGISTRATION_BACKEND');
try { putenv('PIRITUR_REGISTRATION_BACKEND=https://evil.example/'); reject(static fn()=>new RegistrationGateway(transport:static fn()=>throw new RuntimeException('must-not-run')),503); }
finally { $previous === false ? putenv('PIRITUR_REGISTRATION_BACKEND') : putenv('PIRITUR_REGISTRATION_BACKEND='.$previous); }
$tests++;

// Tokens must be canonical 32-byte base64url strings. Header-injection bytes never reach transport.
$calls = 0;
$gateway = new RegistrationGateway(transport:static function() use (&$calls): array { $calls++; return response(publicResult()); });
foreach (['',str_repeat('A',42),str_repeat('A',44),str_repeat('B',43),str_repeat('_',43),$token."\r\nX-Injected: true",str_repeat('/',43),str_repeat('A',42).'='] as $invalidToken) reject(static fn()=>$gateway->request('GET',$invalidToken,null,'https://piritur.com.br'),404,'REGISTRATION_LINK_INVALID');
reject(static fn()=>$gateway->request('DELETE',$token,null,'https://piritur.com.br'),404);
check($calls===0,'Token ou método inválido acessou o transporte.');$tests++;

// Validating a server-derived origin always precedes an outbound call.
foreach (['https://evil.example','https://piritur.com.br.evil.example','https://piritur.com.br/','http://piritur.com.br','null',"http://localhost:8086\r\nX: y"] as $origin) reject(static fn()=>$gateway->request('GET',$token,null,$origin),403,'ORIGIN_REJECTED');
check($calls===0,'Origem inválida acessou o transporte.');$tests++;

// Requests have a closed outer and nested shape, known scalar types and a serialized-byte bound.
reject(static fn()=>$gateway->request('GET',$token,payload(),'https://piritur.com.br'),422);
foreach ([null,[],['url'=>'https://evil.example'],payload(['role'=>'superadmin']),payload(['billingAddress'=>['street'=>'Rua','secret'=>'private']]),payload(['billingAddress'=>['Rua']]),payload(['billingAddress'=>['street'=>['private'=>'data']]]),payload(['acceptedPrivacy'=>'true']),payload(['document'=>['private'=>'data']]),payload(['summary'=>"\xC3\x28"])] as $invalidPayload) reject(static fn()=>$gateway->request('POST',$token,$invalidPayload,'https://piritur.com.br'),422,'REGISTRATION_INVALID');
reject(static fn()=>$gateway->request('POST',$token,payload(['summary'=>str_repeat('á',RegistrationGateway::MAX_BYTES)]),'https://piritur.com.br'),413,'BODY_TOO_LARGE');
check($calls===0,'Payload inválido acessou o transporte.');$tests++;

// The exact serialized size is permitted; one additional byte is rejected before transport.
$boundary = payload(['summary'=>'']);
$baseBytes = strlen(json_encode($boundary,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
$boundary['summary'] = str_repeat('x',RegistrationGateway::MAX_BYTES-$baseBytes);
$calls = 0;
$gateway = new RegistrationGateway(transport:static function($method,$url,$sentToken,$body)use(&$calls):array{$calls++;check(strlen($body)===RegistrationGateway::MAX_BYTES,'Corpo no limite mudou de tamanho.');return response(['invitation'=>invitation(['status'=>'submitted']),'received'=>true]);});
check($gateway->request('POST',$token,$boundary,'https://piritur.com.br')['received']===true&&$calls===1,'Corpo no limite foi recusado.');
$boundary['summary'].='x';reject(static fn()=>$gateway->request('POST',$token,$boundary,'https://piritur.com.br'),413);check($calls===1,'Corpo acima do limite atingiu transporte.');$tests++;

// GET is one fixed call with the token separated from the URL and no customer body.
$calls = 0;
$gateway = new RegistrationGateway(endpoint:RegistrationGateway::LOCAL_ENDPOINT,transport:static function($method,$url,$sentToken,$body,$origin) use (&$calls,$token): array {
    $calls++;check($method==='GET'&&$url===RegistrationGateway::LOCAL_ENDPOINT&&$sentToken===$token&&$body===null&&$origin==='http://localhost:8086','Contrato do GET alterado.');
    return response(publicResult(['invitation'=>invitation(['businessName'=>'<script>Texto literal</script>','document'=>'private-document','tenantId'=>'private-tenant']),'commercialPolicy'=>policy(['apiKey'=>'private-key']),'categories'=>[['id'=>'hospedagem','label'=>'Pousadas e hotéis','private'=>'private-notes']],'submission'=>['email'=>'private-contact'],'token'=>'private-token']));
});
$safe = $gateway->request('GET',$token,null,'http://localhost:8086');
check($calls===1&&array_keys($safe)===['invitation','commercialPolicy','categories'],'Contrato público do GET inválido.');
check($safe['invitation']['businessName']==='<script>Texto literal</script>','Texto público foi interpretado ou alterado.');
check(array_keys($safe['invitation'])===['id','businessName','status','expiresAt'],'Convite expôs campos administrativos.');
check($safe['commercialPolicy']===policy()&&$safe['categories']===[['id'=>'hospedagem','label'=>'Pousadas e hotéis']],'Política ou categorias não foram filtradas.');
check(!str_contains(json_encode($safe),'private-'),'Campo privado sobreviveu no GET.');$tests++;

// A successful POST forwards only the reviewed data once and exposes only a receipt.
$calls = 0;$expectedPayload = payload();
$gateway = new RegistrationGateway(transport:static function($method,$url,$sentToken,$body,$origin) use (&$calls,$token,$expectedPayload): array {
    $calls++;check($method==='POST'&&$url===RegistrationGateway::ENDPOINT&&$sentToken===$token&&$origin==='https://piritur.com.br','Contrato do POST alterado.');
    check(json_decode($body,true,20,JSON_THROW_ON_ERROR)===$expectedPayload,'O payload foi alterado ou recebeu dados ocultos.');
    return response(['invitation'=>invitation(['status'=>'submitted','document'=>'private-document']),'received'=>true,'commercialPolicy'=>['private'=>'private-policy'],'submission'=>$expectedPayload,'token'=>'private-token']);
});
$receipt = $gateway->request('POST',$token,$expectedPayload,'https://piritur.com.br');
check($calls===1&&array_keys($receipt)===['invitation','received']&&$receipt['received']===true&&$receipt['invitation']['status']==='submitted','Contrato do recibo inválido.');
check(!str_contains(json_encode($receipt),'private-')&&!str_contains(json_encode($receipt),'qa@example.test'),'O recibo expôs a submissão.');$tests++;

// Malformed public contracts cannot fall back to raw data or a false success state.
$bad = [publicResult(['invitation'=>invitation(['id'=>'bad'])]),publicResult(['invitation'=>invitation(['businessName'=>' '])]),publicResult(['invitation'=>invitation(['businessName'=>"A\nB"])]),publicResult(['invitation'=>invitation(['status'=>'superadmin'])]),publicResult(['invitation'=>invitation(['expiresAt'=>'2026-02-30T12:00:00.000Z'])]),publicResult(['invitation'=>invitation(['expiresAt'=>str_repeat('x',10000)])]),publicResult(['commercialPolicy'=>policy(['currency'=>'USD'])]),publicResult(['commercialPolicy'=>policy(['generalAmountCents'=>'6000'])]),publicResult(['commercialPolicy'=>policy(['personAmountCents'=>-1])]),publicResult(['commercialPolicy'=>policy(['introductoryMonths'=>0])]),publicResult(['commercialPolicy'=>policy(['clickBillingEnabled'=>'false'])]),publicResult(['commercialPolicy'=>[]]),publicResult(['categories'=>[]]),publicResult(['categories'=>['hospedagem'=>['id'=>'hospedagem','label'=>'Pousadas']]]),publicResult(['categories'=>[['id'=>'private','label'=>'Private']]]),publicResult(['categories'=>[['id'=>'hospedagem','label'=>' ']]]),publicResult(['categories'=>[['id'=>'hospedagem','label'=>'Pousadas'],['id'=>'hospedagem','label'=>'Duplicado']]])];
foreach ($bad as $data) { $gateway = new RegistrationGateway(transport:static fn():array=>response($data));reject(static fn()=>$gateway->request('GET',$token,null,'https://piritur.com.br'),503); }
foreach ([['invitation'=>invitation(['status'=>'submitted']),'received'=>false],['invitation'=>invitation(['status'=>'invited']),'received'=>true],['invitation'=>invitation(['status'=>'approved']),'received'=>'true']] as $data) { $gateway = new RegistrationGateway(transport:static fn():array=>response($data));reject(static fn()=>$gateway->request('POST',$token,payload(),'https://piritur.com.br'),503); }
$tests++;

// Remote failures are bounded, never retried and do not expose internal errors.
foreach ([static fn()=>throw new RuntimeException('private-transport-error'),static fn()=>response(['error'=>'private-upstream-error','code'=>'UPSTREAM_INTERNAL'],500),static fn()=>['status'=>200,'type'=>'text/html','body'=>'private-html'],static fn()=>['status'=>200,'type'=>'application/json','body'=>'{invalid'],static fn()=>['status'=>200,'type'=>'application/json','body'=>'[]'],static fn()=>['status'=>200,'type'=>'application/json','body'=>str_repeat('x',65537)],static fn()=>['status'=>'200','type'=>'application/json','body'=>'{}'],static fn()=>response(publicResult(),302)] as $transport) {
    $calls = 0;$gateway = new RegistrationGateway(transport:static function() use(&$calls,$transport):array{$calls++;return $transport();});
    try {$gateway->request('GET',$token,null,'https://piritur.com.br');throw new RuntimeException('Falha remota foi aceita.');}
    catch(RegistrationError $error){check($error->httpStatus===503&&$error->publicCode==='REGISTRATION_UNAVAILABLE'&&!str_contains($error->getMessage(),'private-'),'Erro remoto foi exposto.');}
    check($calls===1,'A operação repetiu o transporte.');
}
foreach ([400,403,404,409,410,413,422,429] as $status) {$gateway=new RegistrationGateway(transport:static fn():array=>response(['error'=>'Mensagem segura.','code'=>'SAFE_FAILURE'],$status));reject(static fn()=>$gateway->request('POST',$token,payload(),'https://piritur.com.br'),$status,'SAFE_FAILURE');}
$tests++;

// Exercise the actual PHP endpoint guards with an in-memory php://input fixture.
// Every case fails before a transport can run; no cURL request is made.
final class RegistrationInputFixture {
    public mixed $context;
    public static string $body='';private int $position=0;
    public function stream_open(string $path,string $mode,int $options,?string &$openedPath): bool {return $path==='php://input';}
    public function stream_read(int $count): string {$data=substr(self::$body,$this->position,$count);$this->position+=strlen($data);return $data;}
    public function stream_eof(): bool {return $this->position>=strlen(self::$body);}
    public function stream_stat(): array {return [];}
}
function apiResult(array $server,array $query=[],string $body=''): array {
    $_SERVER=$server;$_GET=$query;RegistrationInputFixture::$body=$body;http_response_code(200);ob_start();
    try {include dirname(__DIR__).'/public/cadastro/api.php';$raw=ob_get_contents();}
    finally {ob_end_clean();}
    return ['status'=>http_response_code(),'body'=>json_decode($raw,true,20,JSON_THROW_ON_ERROR)];
}
check(stream_wrapper_unregister('php'),'Não foi possível preparar o input simulado.');
check(stream_wrapper_register('php',RegistrationInputFixture::class),'Não foi possível registrar o input simulado.');
try {
    $local=['HTTP_HOST'=>'localhost:8086','REQUEST_METHOD'=>'GET'];
    $answer=apiResult($local+['HTTP_ORIGIN'=>'https://evil.example']);check($answer['status']===403&&$answer['body']['code']==='ORIGIN_REJECTED','ChatError de origem perdeu status/código.');
    $answer=apiResult($local,['token'=>'must-not-travel-in-query']);check($answer['status']===422,'Query não foi recusada.');
    $answer=apiResult(['HTTP_HOST'=>'localhost:8086','REQUEST_METHOD'=>'DELETE']);check($answer['status']===405,'Método proibido não foi recusado.');
    $post=['HTTP_HOST'=>'localhost:8086','HTTP_ORIGIN'=>'http://localhost:8086','REQUEST_METHOD'=>'POST','HTTP_X_REGISTRATION_TOKEN'=>$token];
    $answer=apiResult($post+['CONTENT_TYPE'=>'text/plain']);check($answer['status']===415,'Tipo de conteúdo inválido não foi recusado.');
    $answer=apiResult($post+['CONTENT_TYPE'=>'application/json','CONTENT_LENGTH'=>(string)(RegistrationGateway::MAX_BYTES+1)]);check($answer['status']===413,'Content-Length não limitou o corpo.');
    $answer=apiResult($post+['CONTENT_TYPE'=>'application/json','CONTENT_LENGTH'=>'0'],[],str_repeat('x',RegistrationGateway::MAX_BYTES+1));check($answer['status']===413,'Leitura real do corpo ultrapassou o limite.');
    $answer=apiResult($post+['CONTENT_TYPE'=>'application/json'],[],'{invalid');check($answer['status']===400&&$answer['body']['code']==='INVALID_JSON','JSON inválido não foi recusado.');
    $answer=apiResult($post+['CONTENT_TYPE'=>'application/json'],[],'[]');check($answer['status']===422,'Lista JSON não foi recusada.');
    $answer=apiResult($post+['CONTENT_TYPE'=>'application/json'],[],'{"url":"https://evil.example/"}');check($answer['status']===422,'Payload aberto não foi recusado.');
    $answer=apiResult($local+['HTTP_X_REGISTRATION_TOKEN'=>'invalid']);check($answer['status']===404,'Token inválido não foi recusado.');
} finally {stream_wrapper_restore('php');}
$tests++;

echo json_encode(['tests'=>$tests,'passed'=>$tests,'externalRequests'=>0],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE).PHP_EOL;
