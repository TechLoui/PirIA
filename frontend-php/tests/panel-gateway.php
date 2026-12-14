<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/PanelGateway.php';
use PiriTour\PanelError;
use PiriTour\PanelGateway;

$panelTests = 0;
$panelFailures = [];
function panelCheck(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function panelReject(callable $action, int $status): void {
    try { $action(); }
    catch (PanelError $error) { panelCheck($error->httpStatus === $status, 'Status rejeitado inesperado: ' . $error->httpStatus . ', esperado ' . $status); return; }
    throw new RuntimeException('Entrada insegura foi aceita; esperado HTTP ' . $status . '.');
}
function panelTest(string $name, callable $test): void {
    global $panelTests, $panelFailures;
    $panelTests++;
    try { $test(); } catch (Throwable $error) { $panelFailures[] = ['test' => $name, 'failure' => $error->getMessage()]; }
}
function panelServer(array $changes = []): array {
    return array_replace(['REQUEST_METHOD'=>'GET','REQUEST_URI'=>'/painel/api/nagabot/session','HTTP_HOST'=>'piritur.com.br','HTTPS'=>'on','HTTP_ORIGIN'=>'https://piritur.com.br','REMOTE_ADDR'=>'203.0.113.42'], $changes);
}
function panelResponse(string $body = '{"ok":true}', int $status = 200, string $type = 'application/json; charset=utf-8', array $headers = []): array {
    return ['status'=>$status,'type'=>$type,'body'=>$body,'headers'=>$headers];
}
function panelGateway(array &$calls, array $response = []): PanelGateway {
    $answer = $response ?: panelResponse();
    return new PanelGateway(static function(string $method, string $url, ?string $body, array $headers, int $limit) use (&$calls, $answer): array {
        $calls[] = ['method'=>$method,'url'=>$url,'body'=>$body,'headers'=>$headers,'limit'=>$limit];
        return $answer;
    });
}
function panelHeader(array $headers, string $name): array {
    return array_values(array_filter($headers, static fn(string $value): bool => strncasecmp($value, $name . ':', strlen($name)+1) === 0));
}
function panelCookie(string $extra = ''): string { return 'Set-Cookie: __Host-nagabot_session=aaa.bbb.ccc; Path=/; HttpOnly; Secure; SameSite=Strict' . $extra; }

// Every destination and key below is synthetic. The injected transport never opens a socket.
$panelEnvironment = ['PIRITUR_BACKEND_URL'=>'https://api.example.test','PIRITUR_PUBLIC_ORIGIN'=>'https://piritur.com.br','PIRITUR_PREVIEW_ORIGIN'=>'https://preview.example.test','PIRITUR_HOSTINGER_BRIDGE_KEY'=>str_repeat('x',48)];
$panelPrevious = [];
foreach ($panelEnvironment as $name=>$value) { $panelPrevious[$name] = getenv($name); putenv($name . '=' . $value); }
try {
    panelTest('prospect photo previews use the authenticated bounded image route',static function():void{
        $calls=[];$gateway=panelGateway($calls,panelResponse('image-fixture',200,'image/webp'));
        $result=$gateway->forward(panelServer(['REQUEST_URI'=>'/painel/api/nagabot/admin/crm/prospects/contact-1/onboarding/photos/photo-1','HTTP_COOKIE'=>'__Host-nagabot_session=aaa.bbb.ccc']),'');
        panelCheck(count($calls)===1,'A prévia não foi encaminhada.');
        panelReject(static fn()=>panelGateway($calls,panelResponse('image-fixture',200,'image/webp'))->forward(panelServer(['REQUEST_URI'=>'/painel/api/nagabot/admin/crm/prospects/contact-1/onboarding/photos/photo-1/extra']),''),503);
    });
    panelTest('fixed upstream and authenticated bridge use server-derived IP only', static function(): void {
        $calls=[]; $gateway=panelGateway($calls);
        $gateway->forward(panelServer(['REQUEST_URI'=>'/painel/api/nagabot/tenants/client/workspace/dashboard?from=2026-12-01&to=2026-12-03','HTTP_X_FORWARDED_FOR'=>'198.51.100.77','HTTP_X_PIRITUR_CLIENT_IP'=>'198.51.100.88','HTTP_X_FORWARDED_HOST'=>'evil.example.test']), '');
        panelCheck(count($calls)===1, 'Quantidade inesperada de consultas.');
        panelCheck($calls[0]['url']==='https://api.example.test/api/nagabot/tenants/client/workspace/dashboard?from=2026-12-01&to=2026-12-03', 'Destino ou query alterados.');
        panelCheck(panelHeader($calls[0]['headers'],'X-Piritur-Bridge')===['X-Piritur-Bridge: '.str_repeat('x',48)], 'Chave privada não enviada pelo servidor.');
        panelCheck(panelHeader($calls[0]['headers'],'X-Piritur-Client-IP')===['X-Piritur-Client-IP: 203.0.113.42'], 'IP do cliente foi aceito de um cabeçalho não confiável.');
        panelCheck(panelHeader($calls[0]['headers'],'Origin')===['Origin: https://piritur.com.br'], 'Origem pública incorreta.');
        panelCheck(panelHeader($calls[0]['headers'],'X-Forwarded-For')===[], 'X-Forwarded-For do navegador foi repassado.');
        $calls=[]; $gateway->forward(panelServer(['REMOTE_ADDR'=>'2001:db8::1']), '');
        panelCheck(panelHeader($calls[0]['headers'],'X-Piritur-Client-IP')===['X-Piritur-Client-IP: 2001:db8::1'], 'IPv6 remoto válido não preservado.');
        $calls=[]; $gateway->forward(panelServer(['REMOTE_ADDR'=>"203.0.113.1\r\nX: unsafe"]), '');
        panelCheck(panelHeader($calls[0]['headers'],'X-Piritur-Client-IP')===[], 'IP inválido virou cabeçalho.');
    });

    panelTest('only one valid host session cookie reaches the backend', static function(): void {
        $calls=[]; $gateway=panelGateway($calls);
        $gateway->forward(panelServer(['HTTP_COOKIE'=>'analytics=not-forwarded; __Host-nagabot_session=aaa.bbb.ccc; theme=night']), '');
        panelCheck(panelHeader($calls[0]['headers'],'Cookie')===['Cookie: __Host-nagabot_session=aaa.bbb.ccc'], 'Cookies de outros sistemas foram repassados.');
        $before=count($calls);
        foreach (['__Host-nagabot_session=aaa.bbb.ccc; __Host-nagabot_session=ddd.eee.fff',"__Host-nagabot_session=aaa.bbb.ccc\r\nX: bad",'__Host-nagabot_session=not-a-session','__Host-nagabot_session='.str_repeat('a',4300)] as $cookie) panelReject(static fn()=>$gateway->forward(panelServer(['HTTP_COOKIE'=>$cookie]), ''),403);
        panelCheck(count($calls)===$before,'Cookie inválido acessou o transporte.');
    });

    panelTest('session cookies preserve Secure HttpOnly SameSite Strict and root path, including logout', static function(): void {
        $calls=[]; $cookie=panelCookie('; Max-Age=28800');
        $result=panelGateway($calls,panelResponse(headers:[$cookie,'Set-Cookie: __Host-nagabot_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']))->forward(panelServer(), '');
        panelCheck(panelHeader($result['headers'],'Set-Cookie')===[$cookie,'Set-Cookie: __Host-nagabot_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'], 'Cookie seguro ou remoção da sessão foi alterado.');
        foreach ([str_replace('; Secure','',panelCookie()),str_replace('; HttpOnly','',panelCookie()),str_replace('; SameSite=Strict','; SameSite=Lax',panelCookie()),str_replace('Path=/;','Path=/painel/;',panelCookie()),panelCookie('; Domain=piritur.com.br'),'Set-Cookie: other-session=value; Path=/; Secure; HttpOnly; SameSite=Strict'] as $unsafe) {
            $captured=[]; panelReject(static fn()=>panelGateway($captured,panelResponse(headers:[$unsafe]))->forward(panelServer(), ''),503);
        }
    });

    panelTest('conflicting cookie attributes are rejected instead of weakening session policy', static function(): void {
        foreach ([panelCookie('; SameSite=None'),panelCookie('; Path=/elsewhere'),panelCookie('; samesite=Lax')] as $unsafe) {
            $calls=[]; panelReject(static fn()=>panelGateway($calls,panelResponse(headers:[$unsafe]))->forward(panelServer(), ''),503);
        }
    });

    panelTest('foreign and injected origins or host names never reach the upstream', static function(): void {
        $calls=[]; $gateway=panelGateway($calls);
        foreach (['https://evil.example.test','https://piritur.com.br.evil.example.test','http://piritur.com.br','null',"https://piritur.com.br\r\nInjected: bad"] as $origin) foreach (['GET','POST','PUT','PATCH'] as $method) {
            panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_METHOD'=>$method,'HTTP_ORIGIN'=>$origin,'CONTENT_TYPE'=>'application/json']),$method==='GET'?'':'{}'),403);
        }
        foreach (['evil.example.test',"piritur.com.br\r\nInjected: bad",'piritur.com.br@evil.example.test'] as $host) panelReject(static fn()=>$gateway->forward(panelServer(['HTTP_HOST'=>$host]), ''),403);
        panelReject(static fn()=>$gateway->forward(panelServer(['HTTPS'=>'off']), ''),403);
        panelCheck($calls===[], 'Origem ou host inválido acessou a rede.');
    });

    panelTest('all mutation methods require an explicit matching origin', static function(): void {
        foreach (['POST','PUT','PATCH'] as $method) {
            $calls=[]; $server=panelServer(['REQUEST_METHOD'=>$method,'CONTENT_TYPE'=>'application/json']);unset($server['HTTP_ORIGIN']);
            panelReject(static fn()=>panelGateway($calls)->forward($server, '{}'),403);
            panelCheck($calls===[], 'Mutação sem Origin foi encaminhada.');
        }
    });

    panelTest('paths cannot select another host, traverse directories or inject headers', static function(): void {
        $calls=[]; $gateway=panelGateway($calls);
        foreach (['https://evil.example.test/api/nagabot/session','//evil.example.test/api/nagabot/session','/painel/api/nagabot/../private','/painel/api/nagabot/%2e%2e/private','/painel/api/nagabot/%252e%252e/private','/painel/api//nagabot/session','/painel/api/nagabot/session#fragment',"/painel/api/nagabot/session\r\nX: bad",'/painel/api/nagabot\\session','/painel/api/nagabot/session?x=%0d%0aInjected','/painel/api/nagabot/session?x=%ZZ'] as $uri) panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_URI'=>$uri]), ''),422);
        panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_URI'=>'/painel/api/private/secrets']), ''),404);
        panelCheck($calls===[], 'URI inválida acessou o transporte.');
        $gateway->forward(panelServer(['REQUEST_URI'=>'/painel/api/nagabot/session?url=https%3A%2F%2Fevil.example.test%2F']), '');
        panelCheck(parse_url($calls[0]['url'],PHP_URL_HOST)==='api.example.test', 'Parâmetro de query virou destino HTTP.');
    });

    panelTest('binary WebP and PDF responses survive byte for byte with private no-store policy', static function(): void {
        $webp="RIFF\x00\xff\x80WEBP\x00\x01\x00";
        $pdf="%PDF-1.7\n\x00\xff\x80\n%%EOF";
        foreach ([['/painel/api/nagabot/tenants/client/media/photo/content','image/webp',$webp],['/painel/api/piria/media/client/photo','image/webp',$webp],['/painel/api/nagabot/tenants/client/branding/logo/content','image/webp',$webp],['/painel/api/piria/branding/client/logo','image/webp',$webp],['/painel/api/nagabot/tenants/client/workspace/report.pdf','application/pdf',$pdf]] as [$path,$type,$bytes]) {
            $calls=[];$result=panelGateway($calls,panelResponse($bytes,200,$type,['Content-Disposition: attachment; filename="untrusted-name.pdf"']))->forward(panelServer(['REQUEST_URI'=>$path]), '');
            panelCheck($result['body']===$bytes, 'Bytes binários foram corrompidos.');
            panelCheck(panelHeader($result['headers'],'Content-Type')===['Content-Type: '.$type], 'MIME binário incorreto.');
            panelCheck(panelHeader($result['headers'],'Cache-Control')===['Cache-Control: private, no-store'], 'Resposta privada permitiu cache.');
            panelCheck(panelHeader($result['headers'],'X-Content-Type-Options')===['X-Content-Type-Options: nosniff'], 'Proteção nosniff não preservada.');
            if($type==='application/pdf')panelCheck(panelHeader($result['headers'],'Content-Disposition')===['Content-Disposition: attachment; filename="PiriTur-relatorio.pdf"'], 'Nome remoto não foi substituído pelo nome fixo.');
            panelReject(static fn()=>panelGateway($calls)->forward(panelServer(['REQUEST_URI'=>$path,'REQUEST_METHOD'=>'POST','CONTENT_TYPE'=>'application/json']),'{}'),405);
        }
    });

    panelTest('normal JSON is bounded to 32 KiB and only photo upload accepts the larger bound', static function(): void {
        $calls=[];$gateway=panelGateway($calls);
        $normal='{"value":"'.str_repeat('a',32768-strlen('{"value":""}')).'"}';
        panelCheck(strlen($normal)===32768, 'Fixture do limite normal incorreta.');
        $server=panelServer(['REQUEST_METHOD'=>'POST','REQUEST_URI'=>'/painel/api/nagabot/auth/login','CONTENT_TYPE'=>'application/json']);
        $gateway->forward($server,$normal);
        panelReject(static fn()=>$gateway->forward($server,$normal.' '),413);
        panelReject(static fn()=>$gateway->forward(array_replace($server,['CONTENT_LENGTH'=>'32769']),'{}'),413);
        $upload='{"data":"'.str_repeat('a',PanelGateway::MAX_BODY_BYTES-strlen('{"data":""}')).'"}';
        $uploadServer=array_replace($server,['REQUEST_URI'=>'/painel/api/nagabot/tenants/client/media']);
        $gateway->forward($uploadServer,$upload);
        panelReject(static fn()=>$gateway->forward($uploadServer,$upload.' '),413);
        panelReject(static fn()=>$gateway->forward(array_replace($uploadServer,['REQUEST_METHOD'=>'PUT']),$upload),413);
        panelReject(static fn()=>$gateway->forward(array_replace($uploadServer,['REQUEST_URI'=>'/painel/api/nagabot/tenants/client/media/import']),$upload),413);
        panelCheck(count($calls)===2, 'Payload inválido foi enviado ou requisição válida foi repetida.');
    });

    panelTest('unsupported methods, invalid JSON or body types fail before transport', static function(): void {
        $calls=[];$gateway=panelGateway($calls);
        foreach(['DELETE','HEAD','OPTIONS','TRACE'] as $method)panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_METHOD'=>$method]), ''),405);
        panelReject(static fn()=>$gateway->forward(panelServer(), '{}'),422);
        foreach(['text/plain','application/x-www-form-urlencoded','multipart/form-data; boundary=abc'] as $type)panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_METHOD'=>'POST','CONTENT_TYPE'=>$type]),'{}'),415);
        foreach(['{','"scalar"','null','true'] as $body)panelReject(static fn()=>$gateway->forward(panelServer(['REQUEST_METHOD'=>'POST','CONTENT_TYPE'=>'application/json']),$body),422);
        panelCheck($calls===[], 'Método, tipo ou JSON inválido acessou o transporte.');
    });

    panelTest('401 403 429 and retry metadata remain errors instead of becoming HTTP 200', static function(): void {
        foreach([401,403,429] as $status){
            $calls=[];$body='{"error":"Sem acesso","code":"ACCESS_DENIED"}';
            $result=panelGateway($calls,panelResponse($body,$status,headers:['Retry-After: 60','RateLimit: limit=20, remaining=0, reset=60']))->forward(panelServer(), '');
            panelCheck($result['status']===$status&&$result['body']===$body, 'Status ou corpo de erro foi alterado.');
            panelCheck(panelHeader($result['headers'],'Retry-After')===['Retry-After: 60'], 'Retry-After não foi preservado.');
        }
    });

    panelTest('redirects HTML malformed JSON and oversize responses are not relayed', static function(): void {
        foreach([301,302,303,307,308] as $status){$calls=[];panelReject(static fn()=>panelGateway($calls,panelResponse(status:$status))->forward(panelServer(), ''),503);}
        foreach([panelResponse('<html>login</html>',200,'text/html'),panelResponse('not-json',200,'application/json'),panelResponse('{}',200,'image/webp'),panelResponse(str_repeat('x',12582913),200,'application/json')] as $answer){$calls=[];panelReject(static fn()=>panelGateway($calls,$answer)->forward(panelServer(), ''),503);}
        $gateway=new PanelGateway(static fn()=>throw new RuntimeException('Private upstream detail must not leak'));
        try{$gateway->forward(panelServer(), '');throw new RuntimeException('Falha de transporte foi aceita.');}catch(PanelError $error){panelCheck($error->httpStatus===503&&!str_contains($error->getMessage(),'Private upstream'),'Detalhes privados vazaram ao cliente.');}
    });

    panelTest('activation token stays in its dedicated header with a 2 KiB request bound', static function(): void {
        $calls=[];$gateway=panelGateway($calls);$token=str_repeat('A',43);
        $server=panelServer(['REQUEST_URI'=>'/painel/api/piria/access-activation','HTTP_X_ACCESS_TOKEN'=>$token]);
        $gateway->forward($server,'');
        panelCheck(panelHeader($calls[0]['headers'],'X-Access-Token')===['X-Access-Token: '.$token], 'Token não foi encaminhado no cabeçalho dedicado.');
        panelCheck(!str_contains($calls[0]['url'],$token), 'Token apareceu na URL.');
        $body='{"password":"'.str_repeat('x',2048-strlen('{"password":""}')).'"}';
        $post=array_replace($server,['REQUEST_METHOD'=>'POST','CONTENT_TYPE'=>'application/json']);
        $gateway->forward($post,$body);
        panelReject(static fn()=>$gateway->forward($post,$body.' '),413);
        foreach(['',str_repeat('A',42),$token."\r\nX: injected"] as $bad)panelReject(static fn()=>$gateway->forward(array_replace($server,['HTTP_X_ACCESS_TOKEN'=>$bad]),''),422);
        panelCheck(count($calls)===2, 'Ativação inválida acessou o transporte.');
    });
    panelTest('branding accepts only its bounded JSON upload route and never forwards arbitrary binary targets', static function(): void {
        $calls=[];$body=json_encode(['base64'=>str_repeat('A',40000),'mime'=>'image/png','attribution'=>'Acervo oficial','rightsConfirmed'=>true,'expectedVersion'=>''],JSON_THROW_ON_ERROR);
        $post=panelServer(['REQUEST_METHOD'=>'POST','REQUEST_URI'=>'/painel/api/nagabot/tenants/client/branding','CONTENT_TYPE'=>'application/json']);
        panelGateway($calls)->forward($post,$body);panelCheck(count($calls)===1,'Logo dentro do limite não foi encaminhada.');
        panelReject(static fn()=>panelGateway($calls)->forward(array_replace($post,['REQUEST_URI'=>'/painel/api/nagabot/tenants/client/branding/other']),$body),413);
        panelReject(static fn()=>panelGateway($calls)->forward(array_replace($post,['REQUEST_URI'=>'/painel/api/piria/branding/client/logo']),'{}'),405);
        panelReject(static fn()=>panelGateway($calls)->forward(array_replace($post,['CONTENT_LENGTH'=>(string)(PanelGateway::MAX_BODY_BYTES+1)]),$body),413);
        panelCheck(count($calls)===1,'Entrada de logo fora do contrato acessou a rede.');
    });
} finally {
    foreach($panelPrevious as $name=>$value){$value===false?putenv($name):putenv($name.'='.$value);}
}

echo json_encode(['tests'=>$panelTests,'passed'=>$panelTests-count($panelFailures),'failed'=>count($panelFailures),'externalRequests'=>0,'failures'=>$panelFailures],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),PHP_EOL;
exit($panelFailures===[]?0:1);
