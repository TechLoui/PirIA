<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/BackendConfig.php';
require_once dirname(__DIR__) . '/src/ChatGateway.php';
require_once dirname(__DIR__) . '/src/CatalogueGateway.php';
require_once dirname(__DIR__) . '/src/RegistrationGateway.php';
use PiriTour\BackendConfig;
use PiriTour\ChatGateway;
use PiriTour\CatalogueGateway;
use PiriTour\RegistrationGateway;

function check(bool $value, string $message): void { if (!$value) throw new RuntimeException($message); }
function reject(callable $work): void { try { $work(); } catch (Throwable) { return; } throw new RuntimeException('Configuração inválida foi aceita.'); }
$names = ['PIRITUR_PRIVATE_CONFIG','PIRITUR_BACKEND_URL','PIRITUR_PUBLIC_ORIGIN','PIRITUR_PREVIEW_ORIGIN','PIRITUR_HOSTINGER_BRIDGE_KEY','PIRITUR_BRIDGE_KEY','NAGABOT_HOSTINGER_BRIDGE_KEY','PIRITOUR_CHAT_BACKEND','PIRITUR_REGISTRATION_BACKEND'];
$previous = array_combine($names, array_map('getenv', $names));
$server = $_SERVER;
$directory = sys_get_temp_dir() . '/piritur-backend-config-' . bin2hex(random_bytes(8));
mkdir($directory, 0700);
$file = $directory . '/backend.php';
function configure(array $value): void { global $file; file_put_contents($file, '<?php return ' . var_export($value, true) . ';'); }
$tests = 0;
try {
    foreach ($names as $name) putenv($name);
    configure([]); putenv('PIRITUR_PRIVATE_CONFIG=' . $file);
    check(BackendConfig::baseUrl() === 'https://api.piritur.com.br', 'O padrão não usa o domínio do PiriTur.');
    check(BackendConfig::publicOrigin() === 'https://piritur.com.br', 'Origem pública padrão incorreta.');
    check(BackendConfig::headers() === [], 'O padrão não deve conter chave privada.');
    check(BackendConfig::endpoint('/api/piria/chat') === ChatGateway::ENDPOINT, 'Endpoint padrão incorreto.'); $tests++;

    foreach (['https://user:secret@backend.example.test', 'https://backend.example.test/api', 'https://backend.example.test/?x=1', 'https://backend.example.test/#fragment', 'https://backend.example.test:8443', 'http://backend.example.test', 'https://127.0.0.1', "https://backend.example.test\r\nX-Test: injected", '//backend.example.test', 'https://*.example.test'] as $invalid) {
        putenv('PIRITUR_BACKEND_URL=' . $invalid); reject(static fn() => BackendConfig::baseUrl());
    }
    putenv('PIRITUR_BACKEND_URL');
    foreach (['/api/../admin','/api/piria/chat?url=https://evil.example','/api//admin','//evil.example/api/chat','/api/piria/%2e%2e','/api/piria/chat#token'] as $invalid) reject(static fn() => BackendConfig::endpoint($invalid));
    check(!BackendConfig::allowedEndpoint(ChatGateway::ENDPOINT . '?x=1', '/api/piria/chat'), 'Query aberta permitida.');
    check(BackendConfig::allowedEndpoint(ChatGateway::LOCAL_ENDPOINT, '/api/piria/chat'), 'Desenvolvimento local explícito removido.'); $tests++;

    $secret = str_repeat('test-only-', 5);
    configure(['backend_url'=>'https://private.example.test/','bridge_key'=>$secret,'public_origin'=>'https://piritur.com.br','preview_origin'=>'https://piritur-preview.example.test']);
    check(BackendConfig::baseUrl() === 'https://private.example.test', 'Arquivo privado não foi lido.');
    check(BackendConfig::bridgeKey() === $secret, 'Chave do arquivo privado não foi lida.');
    putenv('PIRITUR_BACKEND_URL=https://override.example.test');
    check(BackendConfig::baseUrl() === 'https://override.example.test', 'Variável não tem precedência.');
    putenv('PIRITUR_BACKEND_URL');
    check(BackendConfig::allowedOrigins() === ['https://piritur.com.br','http://localhost:8086','https://piritur-preview.example.test'], 'Origens não estão em lista explícita.');
    check(ChatGateway::requestOrigin(['HTTP_HOST'=>'piritur-preview.example.test','HTTPS'=>'on','HTTP_ORIGIN'=>'https://piritur-preview.example.test'],'POST') === 'https://piritur-preview.example.test', 'Preview explícito não é permitido.');
    reject(static fn() => ChatGateway::requestOrigin(['HTTP_HOST'=>'evil.example','HTTPS'=>'on','HTTP_X_FORWARDED_HOST'=>'piritur.com.br','HTTP_ORIGIN'=>'https://piritur.com.br'],'POST'));
    reject(static fn() => ChatGateway::requestOrigin(['HTTP_HOST'=>'piritur-preview.example.test','HTTPS'=>'on','HTTP_ORIGIN'=>'https://evil.example'],'POST')); $tests++;

    $_SERVER=['REMOTE_ADDR'=>'2001:db8::7','HTTP_X_FORWARDED_FOR'=>'203.0.113.99'];
    check(BackendConfig::headers() === ['X-Piritur-Bridge: '.$secret,'X-Piritur-Client-IP: 2001:db8::7'], 'IP confiável não usa REMOTE_ADDR.');
    $_SERVER=['REMOTE_ADDR'=>"203.0.113.7\r\nInjected: yes",'HTTP_X_FORWARDED_FOR'=>'203.0.113.99'];
    check(BackendConfig::headers() === ['X-Piritur-Bridge: '.$secret], 'IP inválido ou forwarded do visitante foi aceito.');
    putenv('PIRITUR_HOSTINGER_BRIDGE_KEY=' . str_repeat('environment-',4));
    check(BackendConfig::bridgeKey() === str_repeat('environment-',4), 'Alias de variável não foi respeitado.');
    putenv("PIRITUR_HOSTINGER_BRIDGE_KEY=unsafe\r\nHeader: yes"); reject(static fn() => BackendConfig::headers());
    putenv('PIRITUR_HOSTINGER_BRIDGE_KEY'); $tests++;

    // All three gateway entry points use the server destination; visitors cannot pick it.
    $calls = 0;
    $chat = new ChatGateway(transport: static function($method,$url,$body,$origin) use (&$calls): array { $calls++; check($url === 'https://private.example.test/api/piria/chat' && $origin === 'https://piritur.com.br','Chat vazou destino ou origem de preview.'); return ['status'=>200,'type'=>'application/json','body'=>'{"available":true,"provider":"deepseek"}']; });
    $chat->status('https://piritur-preview.example.test');
    $token=rtrim(strtr(base64_encode(str_repeat('t',32)),'+/','-_'),'=');
    $registration = new RegistrationGateway(transport: static function($method,$url,$sentToken,$body,$origin) use (&$calls): array { $calls++; check($url === 'https://private.example.test/api/piria/registration' && $origin === 'https://piritur.com.br','Cadastro não usa destino/origem privados.'); return ['status'=>404,'type'=>'application/json','body'=>'{"code":"registration_unavailable","error":"Cadastro indisponível."}']; });
    reject(static fn() => $registration->request('GET',$token,null,'https://piritur-preview.example.test'));
    $catalogue = new CatalogueGateway($directory.'/cache',static function($url) use (&$calls): array { $calls++; check($url === 'https://private.example.test/api/piria/catalogue?page=1&pageSize=100','Catálogo não usa a conexão privada.'); return ['status'=>200,'type'=>'application/json','body'=>'{"businesses":[],"total":0,"page":1,"pageSize":100,"pages":0}']; });
    $catalogue->query([]); check($calls===3,'Gateway fez tentativas extras.');
    check(!BackendConfig::allowedEndpoint('https://evil.example/api/piria/chat','/api/piria/chat'), 'Destino arbitrário aceito.'); $tests++;

    putenv('PIRITUR_PRIVATE_CONFIG=relative/backend.php'); reject(static fn() => BackendConfig::baseUrl());
    putenv('PIRITUR_PRIVATE_CONFIG=' . $file . '.missing'); reject(static fn() => BackendConfig::baseUrl());
    putenv('PIRITUR_PRIVATE_CONFIG=' . $file);
    configure(['preview_origin'=>'https://*.example.test']); reject(static fn() => BackendConfig::allowedOrigins());
    configure(['bridge_key'=>['not','a','secret']]); reject(static fn() => BackendConfig::bridgeKey()); $tests++;

    echo json_encode(['tests'=>$tests,'passed'=>$tests,'externalRequests'=>0],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE).PHP_EOL;
} finally {
    foreach ($previous as $name=>$value) $value === false ? putenv($name) : putenv($name.'='.$value);
    $_SERVER=$server;
    foreach (glob($directory.'/cache/*') ?: [] as $cache) if (is_file($cache)) unlink($cache);
    if (is_dir($directory.'/cache')) rmdir($directory.'/cache');
    if (is_file($file)) unlink($file);
    if (is_dir($directory)) rmdir($directory);
}
