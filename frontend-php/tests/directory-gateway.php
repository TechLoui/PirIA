<?php
declare(strict_types=1);
require dirname(__DIR__) . '/src/CatalogueGateway.php';
use PiriTour\CatalogueGateway;
use PiriTour\CatalogueError;
function expect(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); }
function row(string $id, string $name, array $extra = []): array { return array_replace(['id'=>$id, 'name'=>$name, 'category'=>'hospedagem', 'summary'=>'Informações de hospedagem em Pirenópolis a confirmar.', 'address'=>'', 'tags'=>[], 'sources'=>[], 'isPartner'=>false,'commercialVisibleUntil'=>'2099-12-31T23:59:59.999Z'], $extra); }
$root = sys_get_temp_dir() . '/piritur-directory-test-' . bin2hex(random_bytes(8));
$tests=0;
try {
    $rows=[row('casa','Casa do Vale'),row('pousada','Pousada Casa de Frida'),row('hotel','Hotel Central'),row('cabana','Cabana Sol'),row('flat','Flats do Cerrado'),row('chacara','Recanto da Paz',['tags'=>['tipo:casas-temporada']]),row('cafe','Café da Praça',['category'=>'gastronomia','isPartner'=>true,'tenantId'=>'PRIVATE','internalNotes'=>'PRIVATE'])];
    $calls=[];
    $transport=static function(string $url) use (&$calls,$rows): array { $calls[]=$url; return ['status'=>200,'type'=>'application/json','body'=>json_encode(['businesses'=>$rows,'total'=>count($rows),'page'=>1,'pageSize'=>100,'pages'=>1])]; };
    $guide=new CatalogueGateway($root,$transport,null,'all');
    $all=$guide->query([])['payload'];
    expect($all['total']===7,'O guia omitiu empresas sem parceria.');
    expect(str_contains($calls[0],'/api/piria/directory?'),'O guia consultou a fonte de destaques.');
    expect(!str_contains(json_encode($all),'PRIVATE')&&!str_contains(json_encode($all),'tenantId'),'O guia vazou dados internos.');$tests++;
    $houses=$guide->query(['category'=>'hospedagem','type'=>'casas-temporada','pageSize'=>'1'])['payload'];
    expect($houses['total']===2&&$houses['pages']===2&&$houses['businesses'][0]['id']==='casa','Filtro e paginação das casas falharam.');
    expect($guide->query(['category'=>'hospedagem','type'=>'casas-temporada','page'=>'2','pageSize'=>'1'])['payload']['businesses'][0]['id']==='chacara','Paginação duplicou casas.');
    expect($guide->query(['category'=>'hospedagem','type'=>'pousadas'])['payload']['businesses'][0]['id']==='pousada','Uma pousada com Casa no nome foi classificada como casa.');$tests++;
    expect($guide->query(['q'=>'Frida','category'=>'hospedagem','type'=>'casas-temporada'])['payload']['total']===0,'Busca ignorou o tipo selecionado.');
    expect($guide->query(['category'=>'gastronomia'])['payload']['total']===1,'Outra categoria foi escondida.');
    expect(count($calls)===1,'Filtros repetiram a importação completa.');$tests++;
    $partners=new CatalogueGateway($root,$transport);
    expect($partners->query(['audience'=>'all'])['payload']['total']===1,'Parâmetro ampliou os destaques para a cidade inteira.');
    expect(count($calls)===2&&str_contains($calls[1],'/api/piria/catalogue?'),'Os caches das duas fontes se misturaram.');$tests++;
    foreach([['type'=>'../../private'],['category'=>'hospedagem','type'=>['casas-temporada']],['publicationStatus'=>'draft']] as $bad){try{$guide->query($bad);throw new RuntimeException('Filtro inválido aceito.');}catch(CatalogueError $e){expect($e->httpStatus===422,'Resposta incorreta para filtro inválido.');}}$tests++;
    $fallback=new CatalogueGateway($root.'/offline',static function():never{throw new RuntimeException('PRIVATE failure');},null,'all');
    try{$fallback->query(['category'=>'hospedagem','type'=>'casas-temporada']);throw new RuntimeException('O catálogo editorial restaurou empresas sem situação comercial.');}catch(CatalogueError $e){expect(!str_contains($e->getMessage(),'PRIVATE failure'),'Falha interna apareceu na resposta.');}$tests++;
    echo json_encode(['tests'=>$tests,'passed'=>$tests,'externalRequests'=>0]).PHP_EOL;
} finally {
    // The only targets are the three test-owned absolute directories created above.
    foreach ([$root.'/offline/directory',$root.'/offline',$root.'/directory',$root] as $dir) {
        if(!is_dir($dir))continue;
        foreach(['snapshot.json','snapshot.lock','last-attempt'] as $file)if(is_file($dir.'/'.$file))unlink($dir.'/'.$file);
        rmdir($dir);
    }
}
