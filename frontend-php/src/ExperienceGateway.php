<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__ . '/BackendConfig.php';

/** Read-only bridge. Vagafogo alone creates reservations and charges. */
final class ExperienceGateway
{
    public const BUSINESS = 'tenant-4967d21b-a24f-4301-adaa-33e957cb6b66';
    private static function icon(mixed $value): string {
        return is_string($value)&&preg_match('~\Ahttps://(?:vagafogo-production\.up\.railway\.app|(?:www\.)?vagafogo\.com\.br)/icons/reservas/[A-Za-z0-9_-]+\.(?:png|webp|jpe?g)\z~D',$value)?$value:'';
    }
    private static function invalid(): \RuntimeException { return new \RuntimeException('Não foi possível consultar as experiências. Tente novamente.'); }
    private static function id(mixed $v): string {
        if (!is_string($v) || !preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $v) || in_array($v,['__proto__','prototype','constructor'],true)) throw self::invalid(); return $v;
    }
    private static function text(mixed $v,int $max=800): string {
        if(!is_string($v)||strlen($v)>$max*4||preg_match('//u',$v)!==1||preg_match_all('/./us',$v)>$max||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v)) throw self::invalid(); return trim($v);
    }
    private static function money(mixed $v): int { if(!is_int($v)||$v<0||$v>1000000000) throw self::invalid(); return $v; }
    public static function checkoutUrl(array $s=[],string $channel='piritur'): string {
        $q=['utm_source'=>$channel==='piria'?'piria':'piritur','utm_medium'=>'referral','utm_campaign'=>'experiencias'];
        if(isset($s['offerId'])) $q[($s['offerType']??'')==='combo'?'combo':'pacote']=self::id($s['offerId']);
        foreach(['date'=>'data','time'=>'horario'] as $from=>$to) if(!empty($s[$from])) $q[$to]=$s[$from];
        foreach(['participants'=>'participantes','ages'=>'idades'] as $from=>$to) if(!empty($s[$from])) $q[$to]=json_encode($s[$from],JSON_THROW_ON_ERROR);
        return 'https://vagafogo.com.br/reservar?'.http_build_query($q,'','&',PHP_QUERY_RFC3986);
    }
    public static function descriptor(array $b): ?array {
        $d=$b['experienceBooking']??null;
        if(($b['id']??'')!==self::BUSINESS||($b['isPartner']??false)!==true||($b['category']??'')!=='passeios'||!in_array($b['website']??'',['https://vagafogo.com.br/','https://www.vagafogo.com.br/'],true)||!is_array($d)||($d['provider']??'')!=='vagafogo'||($d['businessId']??'')!==self::BUSINESS||($d['catalogueAvailable']??false)!==true||($d['confirmationMode']??'')!=='external_checkout') return null;
        return ['provider'=>'vagafogo','businessId'=>self::BUSINESS,'checkoutUrl'=>self::checkoutUrl(),'catalogueAvailable'=>true,'confirmationMode'=>'external_checkout'];
    }
    public static function sanitize(array $r,bool $quote,string $channel='piritur'): array {
        if(($r['businessId']??'')!==self::BUSINESS||($r['provider']??'')!=='vagafogo'||($r['currency']??'')!=='BRL') throw self::invalid();
        foreach(['checkedAt','expiresAt'] as $k) if(!is_string($r[$k]??null)||!preg_match('/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/D',$r[$k])||strtotime($r[$k])===false) throw self::invalid();
        if(strtotime($r['expiresAt'])<=strtotime($r['checkedAt'])||strtotime($r['expiresAt'])-strtotime($r['checkedAt'])>120) throw self::invalid();
        $out=['businessId'=>self::BUSINESS,'provider'=>'vagafogo','name'=>self::text($r['name']??'',160),'currency'=>'BRL','checkedAt'=>$r['checkedAt'],'expiresAt'=>$r['expiresAt']];
        if($quote) {
            $o=$r['offer']??[];
            if(!is_array($o)||!in_array($o['type']??'',['package','combo'],true)||!is_bool($r['available']??null)) throw self::invalid();
            $date=\DateTimeImmutable::createFromFormat('!Y-m-d',is_string($r['date']??null)?$r['date']:'');
            if(!$date||$date->format('Y-m-d')!==$r['date']||!is_string($r['time']??null)||!preg_match('/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/D',$r['time'])) throw self::invalid();
            $p=$r['participants']??[]; $ages=$r['ages']??[];
            if(!is_array($p)||!$p||count($p)>20||!is_array($ages)||count($ages)>20) throw self::invalid();
            foreach($p as $id=>$n) { self::id($id); if(!is_int($n)||$n<1||$n>30) throw self::invalid(); }
            if(array_sum($p)>30||($r['count']??0)!==array_sum($p)) throw self::invalid();
            foreach($ages as $id=>$values) { if(!isset($p[$id])||!is_array($values)||!array_is_list($values)||count($values)!==$p[$id]) throw self::invalid(); foreach($values as $v) if(!is_int($v)||$v<0||$v>120) throw self::invalid(); }
            $times=$r['times']??null; if(!is_array($times)||!array_is_list($times)||count($times)>30) throw self::invalid();
            foreach($times as $t) if(!is_string($t)||!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$t)) throw self::invalid();
            $out+=['offer'=>['id'=>self::id($o['id']??null),'type'=>$o['type'],'name'=>self::text($o['name']??'',160),'iconUrl'=>self::icon($o['iconUrl']??''),'emoji'=>self::text($o['emoji']??'',16)],'date'=>$r['date'],'time'=>$r['time'],'participants'=>$p,'ages'=>(object)$ages,'count'=>$r['count'],'totalCents'=>self::money($r['totalCents']??null),'available'=>$r['available'],'times'=>$times,'notice'=>self::text($r['notice']??'')];
            if($r['available']) $out['checkoutUrl']=self::checkoutUrl(['offerId'=>$o['id'],'offerType'=>$o['type'],'date'=>$r['date'],'time'=>$r['time'],'participants'=>$p,'ages'=>$ages],$channel);
            return $out;
        }
        if(!is_array($r['types']??null)||!array_is_list($r['types'])||count($r['types'])>20||!is_array($r['offers']??null)||!array_is_list($r['offers'])||count($r['offers'])>100) throw self::invalid();
        $out['checkoutUrl']=self::checkoutUrl([],$channel); $out['types']=[]; $out['offers']=[];
        foreach($r['types'] as $t) {
            if(!is_array($t)||!is_bool($t['requiresAge']??null)) throw self::invalid();
            $safe=['id'=>self::id($t['id']??null),'name'=>self::text($t['name']??'',100),'description'=>self::text($t['description']??'',300),'requiresAge'=>$t['requiresAge']];
            foreach(['minAge','maxAge'] as $k) if(isset($t[$k])) { if(!is_int($t[$k])||$t[$k]<0||$t[$k]>120) throw self::invalid(); $safe[$k]=$t[$k]; }
            $out['types'][]=$safe;
        }
        foreach($r['offers'] as $o) {
            if(!is_array($o)||!in_array($o['type']??'',['package','combo'],true)||!is_array($o['prices']??null)) throw self::invalid();
            $prices=[]; foreach($out['types'] as $t) $prices[$t['id']]=self::money($o['prices'][$t['id']]??null);
            $out['offers'][]=['id'=>self::id($o['id']??null),'type'=>$o['type'],'name'=>self::text($o['name']??'',160),'description'=>self::text($o['description']??''),'iconUrl'=>self::icon($o['iconUrl']??''),'emoji'=>self::text($o['emoji']??'',16),'prices'=>$prices,'currency'=>'BRL','notice'=>self::text($o['notice']??''),'petsAllowed'=>is_bool($o['petsAllowed']??null)?$o['petsAllowed']:null,'checkoutUrl'=>self::checkoutUrl(['offerId'=>$o['id'],'offerType'=>$o['type']],$channel)];
        }
        return $out;
    }
    public static function request(?array $selection,string $origin,?callable $transport=null): array {
        $path='/api/piria/experiences'.($selection===null?'':'/quote');
        $url=BackendConfig::endpoint($path).($selection===null?'?businessId='.self::BUSINESS:'');
        if($selection!==null&&(($selection['businessId']??'')!==self::BUSINESS||array_diff(array_keys($selection),['businessId','offerId','offerType','date','time','participants','ages']))) throw self::invalid();
        if($selection!==null) {
            if(!is_array($selection['ages']??null)||!is_array($selection['participants']??null)||!$selection['participants']) throw self::invalid();
            $selection['ages']=(object)$selection['ages'];
        }
        $body=$selection===null?null:json_encode($selection,JSON_THROW_ON_ERROR); $method=$body===null?'GET':'POST';
        $headers=array_merge(['Accept: application/json','Content-Type: application/json','Origin: '.(BackendConfig::bridgeKey()!==''?BackendConfig::publicOrigin():$origin)],BackendConfig::headers());
        if($transport) $response=$transport($method,$url,$body,$headers);
        else {
            $context=stream_context_create(['http'=>['method'=>$method,'header'=>implode("\r\n",$headers)."\r\n",'content'=>$body??'','follow_location'=>0,'max_redirects'=>0,'ignore_errors'=>true,'timeout'=>13],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false]]);
            $stream=@fopen($url,'rb',false,$context); if(!$stream) throw self::invalid();
            try { $bytes=stream_get_contents($stream,262145); $meta=stream_get_meta_data($stream); $status=0; foreach($meta['wrapper_data']??[] as $h) if(preg_match('~^HTTP/\S+\s+(\d{3})~',$h,$m)) $status=(int)$m[1]; if($bytes===false||strlen($bytes)>262144||$meta['timed_out']) throw self::invalid(); $response=['status'=>$status,'body'=>$bytes]; } finally { fclose($stream); }
        }
        if(($response['status']??0)!==200||!is_string($response['body']??null)||strlen($response['body'])>262144) throw self::invalid();
        $r=json_decode($response['body'],true,24,JSON_THROW_ON_ERROR); if(!is_array($r)) throw self::invalid();
        return self::sanitize($r,$selection!==null);
    }
}
