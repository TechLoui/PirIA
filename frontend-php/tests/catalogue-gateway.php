<?php
declare(strict_types=1);

require dirname(__DIR__) . '/src/CatalogueGateway.php';
use PiriTour\CatalogueError;
use PiriTour\CatalogueGateway;

$tests = 0; $directories = [];
function expect(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function rejects(callable $work, string $message): void {
    try { $work(); } catch (CatalogueError) { return; }
    throw new RuntimeException($message);
}
function directory(): string {
    global $directories;
    $path = sys_get_temp_dir() . '/piritour-test-' . bin2hex(random_bytes(8));
    mkdir($path, 0700); $directories[] = $path; return $path;
}
function business(string $id = 'cafe-serra', array $changes = []): array {
    $changes = array_replace(['commercialVisibleUntil'=>'2099-12-31T23:59:59.999Z'],$changes);
    return array_replace(['id'=>$id,'name'=>'Café da Serra','category'=>'gastronomia','summary'=>'Café artesanal em Pirenópolis com vista para a serra.','address'=>'Rua Aurora, 10','city'=>'Pirenópolis','state'=>'GO','website'=>'https://example.org/cafe','instagram'=>'https://www.instagram.com/example/','phone'=>'(62) 99999-0000','whatsapp'=>'+55 62 99999-0000','mapsUrl'=>'https://maps.app.goo.gl/Example123','location'=>null,'googlePlaceId'=>'','verifiedAt'=>'2026-12-03','partner'=>false,'isPartner'=>true,'isFeatured'=>false,'bookingBenefit'=>false,'tags'=>['Café artesanal'],'sources'=>[['url'=>'https://example.org/','title'=>'Site próprio','checkedAt'=>'2026-12-03']],'photos'=>[]],$changes);
}
function response(array $businesses, int $page = 1, ?int $total = null): array {
    $total ??= count($businesses);
    return ['status'=>200,'type'=>'application/json; charset=utf-8','body'=>json_encode(['businesses'=>$businesses,'total'=>$total,'page'=>$page,'pageSize'=>100,'pages'=>(int)ceil($total/100)],JSON_THROW_ON_ERROR)];
}
try {
    $trialNow=strtotime('2026-12-28T18:00:00Z');
    $trialGateway=new CatalogueGateway(directory(),static fn():array=>response([business('expired',['commercialVisibleUntil'=>'2026-12-28T18:00:00.000Z']),business('paid',['commercialVisibleUntil'=>'2027-01-01T03:00:00.000Z']),business('legacy',['commercialVisibleUntil'=>''])]),static function()use(&$trialNow):int{return $trialNow;});
    expect(array_column($trialGateway->query([])['payload']['businesses'],'id')===['paid'],'Teste expirado ou legado sem situação comercial continuou público.');
    $trialNow=strtotime('2027-01-01T03:00:00Z');expect($trialGateway->query([])['payload']['total']===0,'O cache prolongou a visibilidade comercial expirada.');$tests++;
    $featuredRows = [business('regular-a'), business('featured-b', ['isFeatured'=>true]), business('regular-c'), business('featured-d', ['isFeatured'=>true])];
    $featuredGateway = new CatalogueGateway(directory(), static fn():array=>response($featuredRows));
    $featuredIds = array_column($featuredGateway->query([])['payload']['businesses'], 'id');
    expect($featuredIds === ['featured-b','featured-d','regular-a','regular-c'], 'Destaques perderam a prioridade ou mudaram a ordem interna do catálogo.');
    expect($featuredGateway->query(['page'=>'2','pageSize'=>'1'])['payload']['businesses'][0]['id'] === 'featured-d', 'A prioridade dos destaques não foi aplicada antes da paginação.'); $tests++;
    // User-supplied URLs, pagination arrays and oversized searches stop before transport.
    $calls=0; $gateway=new CatalogueGateway(directory(),static function() use (&$calls) { $calls++; return response([business()]); });
    foreach ([['url'=>'https://127.0.0.1/'],['q'=>['x']],['q'=>str_repeat('á',161)],['category'=>'../admin'],['page'=>'0'],['pageSize'=>'101'],['pageSize'=>true],['q'=>"a\0b"]] as $query) rejects(static fn()=>$gateway->query($query),'Consulta inválida foi aceita.');
    expect($calls===0,'Uma busca inválida acessou a rede.'); $tests++;

    // All filters share one snapshot; public fields/URLs and photos are re-whitelisted.
    $now=2000; $calls=0;
    $approved=['url'=>'https://example.org/photo.jpg','sourceUrl'=>'https://example.org/','caption'=>'Fachada','attribution'=>'Café','reviewStatus'=>'approved','displayAllowed'=>true,'provider'=>'official_website'];
    $payload=business('cafe-serra',['internalNotes'=>'secret-tenant-note','tenantId'=>'private-customer','sealedCredentials'=>'never-public','website'=>'https://user:secret@example.org/','photos'=>[$approved,['url'=>'https://example.org/pending.jpg','sourceUrl'=>'https://example.org/','reviewStatus'=>'pending','displayAllowed'=>true,'provider'=>'official_website'],array_replace($approved,['url'=>'https://example.org/google.jpg','provider'=>'google_places'])]]);
    $gateway=new CatalogueGateway(directory(),static function(string $url) use (&$calls,$payload):array { $calls++; expect(str_starts_with($url,CatalogueGateway::ENDPOINT.'?page=1&pageSize=100'),'Destino não é o catálogo fixo.'); expect(!str_contains($url,'q='),'Texto de busca foi enviado ao provedor.'); return response([$payload]); },static function() use (&$now):int{return $now;});
    $first=$gateway->query(['q'=>'CAFE serra']); expect($first['payload']['total']===1,'Busca sem acento/case falhou.');
    $public=$first['payload']['businesses'][0]; expect($public['website']===''&&count($public['photos'])===1,'URL ou imagem não aprovada vazou.');
    expect(!str_contains(json_encode($public),'private-customer')&&!str_contains(json_encode($public),'secret'),'Campo privado vazou.');
    $gateway->query(['category'=>'passeios']); $gateway->query(['q'=>'outro termo']); expect($calls===1,'Filtros diferentes repetiram HTTP no TTL.');
    expect($first['payload']['categories'][1]['count']===1,'Contagem da categoria está incorreta.'); $tests++;

    // Pagination is complete and snapshot refreshes atomically, including after TTL.
    $now=3000; $calls=0; $rows=array_map(static fn(int $i):array=>business('id-'.$i),range(1,101));
    $gateway=new CatalogueGateway(directory(),static function(string $url)use(&$calls,$rows):array{$calls++;parse_str(parse_url($url,PHP_URL_QUERY),$query);$page=(int)$query['page'];return response(array_slice($rows,($page-1)*100,100),$page,101);},static function()use(&$now):int{return $now;});
    $result=$gateway->query(['page'=>'2','pageSize'=>'100']);expect($result['payload']['total']===101&&count($result['payload']['businesses'])===1&&$calls===2,'Paginação não reúne todas as páginas.');
    $now+=61; $gateway->query([]); expect($calls===4,'Snapshot expirado não foi renovado.'); $tests++;

    // A directory above the old 1000-row limit remains complete and uses one shared snapshot.
    $calls=0;$rows=array_map(static fn(int $i):array=>business('large-'.$i,['verificationStatus'=>'unverified','verifiedAt'=>'']),range(1,1500));
    $gateway=new CatalogueGateway(directory(),static function(string $url)use(&$calls,$rows):array{$calls++;parse_str(parse_url($url,PHP_URL_QUERY),$query);$page=(int)$query['page'];return response(array_slice($rows,($page-1)*100,100),$page,1500);});
    $result=$gateway->query(['page'=>'150','pageSize'=>'10']);
    expect($result['payload']['total']===1500&&$result['payload']['pages']===150&&count($result['payload']['businesses'])===10&&$calls===15,'Base de1500 fichas não foi reunida/paginada completamente.');
    expect($result['payload']['businesses'][9]['id']==='large-1500'&&$result['payload']['businesses'][9]['verificationStatus']==='unverified'&&$result['payload']['businesses'][9]['verifiedAt']==='','Publicação aberta fabricou verificação.');
    $gateway->query(['q'=>'Café']);expect($calls===15,'Nova busca repetiu consulta ao backend no mesmo snapshot.');$tests++;
    $explicit=CatalogueGateway::sanitizeBusiness(business('explicit',['verificationStatus'=>'unverified']));
    expect($explicit['verificationStatus']==='unverified'&&$explicit['verifiedAt']==='2026-12-03','Uma data anterior apagou o status explícito.');
    expect(CatalogueGateway::sanitizeBusiness(business())['verificationStatus']==='documented','Ficha documental legada perdeu identificação.');
    rejects(static fn()=>CatalogueGateway::sanitizeBusiness(business('bad',['verificationStatus'=>'invented'])),'Status de conferência inválido foi aceito.');$tests++;

    // Transient failures reuse a bounded stale snapshot and a shared cooldown.
    $now=4000;$calls=0;$fail=false;
    $gateway=new CatalogueGateway(directory(),static function()use(&$calls,&$fail):array{$calls++;if($fail)throw new RuntimeException('private-upstream-message');return response([business()]);},static function()use(&$now):int{return $now;});
    $gateway->query([]);$now+=61;$fail=true;
    expect($gateway->query([])['stale']===true,'Falha transitória descartou snapshot público válido.');
    $gateway->query(['q'=>'café']);expect($calls===2,'Falha repetida não respeitou cooldown.');
    $now+=CatalogueGateway::MAX_STALE;rejects(static fn()=>$gateway->query([]),'Conteúdo antigo demais foi servido.');$tests++;

    // Readers do not launch another fetch while a different PHP worker refreshes.
    $now=5000;$calls=0;$dir=directory();
    $gateway=new CatalogueGateway($dir,static function()use(&$calls):array{$calls++;return response([business()]);},static function()use(&$now):int{return $now;});
    $gateway->query([]);$now+=61;$lock=fopen($dir.'/snapshot.lock','c');flock($lock,LOCK_EX);
    try { expect($gateway->query([])['stale']===true&&$calls===1,'Lock não impediu outra atualização.'); }
    finally {flock($lock,LOCK_UN);fclose($lock);} $tests++;

    // An incomplete or unexpectedly large source never becomes a valid snapshot.
    foreach ([response([business()],1,101),response([business(),business()],1,2),response([],1,1001),['status'=>200,'type'=>'application/json','body'=>str_repeat('x',1048577)],response([business('x',['publicationStatus'=>'draft'])])] as $bad) {
        $gateway=new CatalogueGateway(directory(),static fn():array=>$bad);rejects(static fn()=>$gateway->query([]),'Fonte inválida foi publicada.');
    } $tests++;

    // Local/cache files cannot be configured under the public document root.
    $cachePath=dirname(__DIR__).'/public/piria/cache-must-not-be-public';
    $gateway=new CatalogueGateway($cachePath,static fn():array=>response([business()]));
    rejects(static fn()=>$gateway->query([]),'Cache foi aceito em pasta pública.');
    if (is_dir($cachePath)) rmdir($cachePath); $tests++;

    // Current reviewed city records pass the PHP contract without leaking their
    // private provenance notes or allowing pending media into the response.
    $bundlePath=dirname(__DIR__,2).'/data/pirenopolis/businesses.json';
    if (is_file($bundlePath)) {
        $bundle=json_decode(file_get_contents($bundlePath),true,32,JSON_THROW_ON_ERROR);
        $public=array_values(array_filter($bundle['businesses'],static fn(array $row):bool=>$row['publicationStatus']==='published'));
        $safe=array_map([CatalogueGateway::class,'sanitizeBusiness'],$public);
        expect(count($safe)>=100,'A base revista está incompleta.');
        foreach($safe as $row) {
            expect(!isset($row['internalNotes'])&&!isset($row['tenantId'])&&!isset($row['publicationStatus']),'Campo privado sobreviveu à sanitização da base.');
            foreach($row['photos'] as $photo)expect($photo['reviewStatus']==='approved'&&$photo['displayAllowed']===true,'Foto pendente da base foi exibida.');
        }
        $tests++;
    }
    // Website queries always use trusted partnerships, including unfeatured partners.
    $calls=0;
    $rows=[business('partner',['isPartner'=>true,'isFeatured'=>true]),business('not-featured',['isPartner'=>true,'isFeatured'=>false]),business('legacy',['partner'=>true,'isPartner'=>false,'isFeatured'=>true]),business('plain',['isPartner'=>false])];
    $gateway=new CatalogueGateway(directory(),static function()use(&$calls,$rows):array{$calls++;return response($rows);});
    $featured=$gateway->query(['audience'=>'partners']);
    expect($featured['payload']['total']===2&&$featured['payload']['businesses'][1]['id']==='not-featured','O site omitiu parceiro sem destaque ou promoveu ficha sem parceria.');
    expect($gateway->query(['audience'=>'all'])['payload']['total']===2&&$gateway->query([])['payload']['total']===2&&$calls===1,'Parâmetro legado ou público padrão expandiu o site para não parceiros.');
    rejects(static fn()=>$gateway->query(['audience'=>['partners']]),'Público inválido foi aceito.');
    rejects(static fn()=>$gateway->query(['audience'=>'admin']),'Público administrativo foi aceito.'); $tests++;
    // A logo only travels with a trusted active partner and the fixed public
    // branding route. Blob metadata, foreign hosts and invalid tones are dropped.
    $logoId='01234567-89ab-4cde-8fab-0123456789ab';
    $logo=['id'=>$logoId,'url'=>'https://piritur.com.br/painel/api/piria/branding/client/'.$logoId,'width'=>360,'height'=>110,'attribution'=>'Acervo oficial','displayTone'=>'dark','objectPath'=>'private-bucket-path','generation'=>'private-generation'];
    $safe=CatalogueGateway::sanitizeBusiness(business('logo',['isPartner'=>true,'logo'=>$logo]));
    expect($safe['logo']['displayTone']==='dark'&&$safe['logo']['url']===$logo['url'],'Logo oficial do parceiro não foi preservada.');
    expect(!str_contains(json_encode($safe),'private-bucket')&&!str_contains(json_encode($safe),'generation'),'Metadados privados da logo foram publicados.');
    foreach([array_replace($logo,['url'=>'https://foreign.example/logo.webp']),array_replace($logo,['url'=>$logo['url'].'?token=private']),array_replace($logo,['url'=>'https://piritur.com.br/painel/api/nagabot/tenants/client/branding/'.$logoId.'/content']),array_replace($logo,['displayTone'=>'invented']),array_replace($logo,['width'=>1601])]as$badLogo)expect(!isset(CatalogueGateway::sanitizeBusiness(business('bad-logo',['logo'=>$badLogo]))['logo']),'Uma logo fora do contrato foi aceita.');
    expect(!isset(CatalogueGateway::sanitizeBusiness(business('not-partner',['isPartner'=>false,'logo'=>$logo]))['logo']),'Ficha sem parceria recebeu uma logo comercial.');$tests++;
    // Natural phrasing uses only the shared documented snapshot. Meaningful
    // words remain conjunctive; pizza variants never infer a business category.
    $calls=0;$rows=[
        business('pizzaria',['name'=>'Pizzaria do Centro','summary'=>'Massa artesanal e receitas da casa.','tags'=>['Forno a lenha']]),
        business('vegana',['name'=>'Casa Raízes','summary'=>'Pizza vegana preparada na hora.','tags'=>['Vegano']]),
        business('cafe',['name'=>'Café do Rio','summary'=>'Café artesanal e pão de queijo.','tags'=>['Café']]),
        business('excluded',['name'=>'Pizzaria fora da parceria','summary'=>'Pizzas artesanais no Centro.','isPartner'=>false]),
        business('entregas',['name'=>'Entregas da Praça','category'=>'servicos','summary'=>'Entrega de pizzas em Pirenópolis.','tags'=>['Entrega']]),
        business('gluten',['name'=>'Raízes da Serra','summary'=>'Pizza sem glúten sob consulta.','tags'=>['Sem glúten']]),
    ];
    $gateway=new CatalogueGateway(directory(),static function(string $url)use(&$calls,$rows):array{$calls++;expect(!str_contains($url,'q='),'A frase do visitante foi enviada a um provedor.');return response($rows);});
    $natural=$gateway->query(['q'=>'Quero comer PÍZZAS, em Piri!','category'=>'gastronomia','pageSize'=>'1']);
    expect($natural['payload']['total']===3&&$natural['payload']['pages']===3&&$natural['payload']['businesses'][0]['id']==='pizzaria','Frase natural, acentos, variantes ou paginação falharam.');
    $next=$gateway->query(['q'=>'Quero comer PÍZZAS, em Piri!','category'=>'gastronomia','page'=>'2','pageSize'=>'1']);expect($next['payload']['businesses'][0]['id']==='vegana','A paginação mudou a correspondência da busca.');
    $vegan=$gateway->query(['q'=>'quero pizza vegana']);expect($vegan['payload']['total']===1&&$vegan['payload']['businesses'][0]['id']==='vegana','Termos relevantes foram tratados como alternativas.');
    expect($gateway->query(['q'=>'forno vegana'])['payload']['total']===0,'A busca uniu características de estabelecimentos diferentes.');
    $delivery=$gateway->query(['q'=>'pizza','category'=>'servicos']);expect($delivery['payload']['total']===1&&$delivery['payload']['businesses'][0]['id']==='entregas','A busca deduziu uma categoria em vez de respeitar o botão selecionado.');
    $cafe=$gateway->query(['q'=>'Onde encontrar CAFÉ?']);expect($cafe['payload']['total']===1&&$cafe['payload']['businesses'][0]['id']==='cafe','Uma frase comum ou pontuação impediu a correspondência documental.');
    $partial=$gateway->query(['q'=>'pizzar']);expect($partial['payload']['total']===1&&$partial['payload']['businesses'][0]['id']==='pizzaria','A busca parcial de nomes deixou de funcionar.');
    expect($calls===1,'Frases e filtros diferentes repetiram consultas ao provedor.');$tests++;
    $restricted=$gateway->query(['q'=>'quero pizza sem glúten']);expect($restricted['payload']['total']===1&&$restricted['payload']['businesses'][0]['id']==='gluten','A busca descartou uma restrição textual relevante.');
    expect($gateway->query(['q'=>'pizza não vegana'])['payload']['total']===0,'A busca descartou a negação literal.');
    expect($gateway->query(['q'=>'quero comer'])['payload']['total']===0,'Uma frase sem termos específicos foi expandida para todos os parceiros.');
    expect($gateway->query(['q'=>'...'])['payload']['total']===0,'Pontuação sozinha foi expandida para todos os parceiros.');
    expect($gateway->query(['q'=>'pizza não cadastrada'])['payload']['total']===0,'A busca fabricou um resultado para termos ausentes.');
    expect($calls===1,'A busca restritiva repetiu consultas ao provedor.');$tests++;
    echo json_encode(['tests'=>$tests,'passed'=>$tests,'externalRequests'=>0],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE).PHP_EOL;
} finally {
    foreach ($directories as $dir) {
        foreach (['snapshot.json','snapshot.lock','last-attempt'] as $file) if (is_file($dir.'/'.$file)) unlink($dir.'/'.$file);
        foreach (glob($dir.'/.snapshot-*')?:[] as $file) if(is_file($file))unlink($file);
        if (is_dir($dir)) rmdir($dir);
    }
}
