"""Collect a private Pirenópolis crosswalk. Run from project root with
Python + duckdb + openpyxl. Exports only business data, not owners or homes.
"""
import collections, datetime, json, pathlib, re, sys, unicodedata, urllib.request
import duckdb, openpyxl

folder = pathlib.Path('.nagabot')
folder.mkdir(exist_ok=True)
version = sys.argv[1] if len(sys.argv)>1 else '2026-11'
if not re.fullmatch(r'20\d\d-[01]\d',version): raise ValueError('YYYY-MM')
source = 'https://huggingface.co/datasets/transformai/cnpj/resolve/main/data/'+version+'/estabelecimentos/uf=GO/data_0.parquet'
catalog = 'https://dados.turismo.gov.br/api/3/action/package_search?rows=100'
def download(url,path):
    if not path.exists():
        temp=path.with_suffix('.part')
        with urllib.request.urlopen(url,timeout=180) as f, temp.open('wb') as out:
            while chunk:=f.read(1048576): out.write(chunk)
        temp.replace(path)
    return path
def norm(s):
    return unicodedata.normalize('NFD',str(s)).encode('ascii','ignore').decode().lower().strip()
def digits(s): return re.sub(r'\D','',str(s))
def write(path, data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
parquet = download(source,folder/('go-'+version.replace('-','')+'.parquet'))
table=duckdb.read_parquet(str(parquet)).filter("municipio_ibge='5217302' and situacao='ativa'")
rows=table.project("cnpj,nome_fantasia,cnae_principal,cast(inicio_atividade as varchar),porte,matriz_filial,fonte_arquivo,fonte_versao").fetchall()
businesses={}
for key,name,code,start,size,kind,archive,release in sorted(rows):
    assert release==version and re.fullmatch(r'\d{14}',key) and key not in businesses
    businesses[key]={'cnpj':key,'nome':name or '', 'cnae':code,'inicio':start,'porte':size,'unidade':kind,'arquivo':archive,'turismo':[]}
datasets=['meios-de-hospedagem','agencia-de-turismo','acampamento-turistico','locadora-de-veiculos','restaurantes-cafeterias-e-bares','transportadora-turistica','organizador-de-eventos','centro-de-convencoes','casas-de-espetaculos-e-equipamentos-de-animacao-turistica','empreendimento-de-apoio-ao-turismo-nautico-ou-a-pesca-desportiva','prestador-especializado-em-segmentos-turisticos','prestador-de-servicos-de-infraestrutura-de-apoio-a-eventos']
index=folder/('cad-index-'+version+'.json')
if not index.exists():
    with urllib.request.urlopen(catalog,timeout=150) as f: write(index,json.load(f)['result']['results'])
items={i['name']:i for i in json.loads(index.read_text(encoding='utf8'))}
sources,exceptions=[],[]
for dataset in datasets:
    r=items[dataset]['resources'][-1]
    assert r['url'].startswith('https://dados.turismo.gov.br/') and r['url'].endswith('.xlsx')
    sheet=openpyxl.load_workbook(download(r['url'],folder/(r['id']+'.xlsx')),read_only=True,data_only=True).active
    stream=sheet.values
    header=[norm(v) for v in next(stream)]
    municipal,state=header.index('municipio'),header.index('uf')
    n=0
    for values in stream:
        if norm(values[state])!='go' or norm(values[municipal])!='pirenopolis': continue
        data=dict(zip(header,values))
        key=digits(data['numero de inscricao do cnpj'])
        if not 12<=len(key)<=14: continue
        key=key.zfill(14)
        fields=['nome fantasia','website','telefone comercial','tipo de estabelecimento','tipo de hospedagem','situacao da atividade','unidade habitacionais','leitos','uhs acessiveis','leitos acessiveis','validade do certificado','idiomas']
        info={'fonte':dataset,**{k:str(data[k]).strip()[:300] for k in fields if data.get(k) is not None}}
        if key in businesses: businesses[key]['turismo'].append(info)
        else: exceptions.append({'cnpj':key,**info})
        n+=1
    sources.append({'id':dataset,'url':r['url'],'periodo':r['name'],'registros':n})
    print(dataset,n,flush=True)
summary={'municipio':'Pirenópolis, GO','ibge':'5217302','consultado':str(datetime.date.today()),'competencia':version,'fonte':'Receita Federal via Transformaí (CC BY 4.0), cópia não oficial','url':source,'ativos':len(rows),'comNome':sum(bool(r['nome']) for r in businesses.values()),'comCadastur':sum(bool(r['turismo']) for r in businesses.values()),'pendentes':len(exceptions),'cadastur':sources,'porCnae':dict(collections.Counter(r['cnae'] for r in businesses.values()).most_common())}
if not summary['comCadastur']: raise ValueError('No matches, check the source schema')
write(folder/'piri-registry.json',{'resumo':summary,'estabelecimentos':list(businesses.values()),'revisar':exceptions})
write(pathlib.Path('data/pirenopolis/establishment-counts.json'),summary)
