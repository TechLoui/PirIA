<?php
declare(strict_types=1);
namespace PiriTour;
use Closure;
use Throwable;
require_once __DIR__ . '/PanelGateway.php';

/** Fixed public capability endpoint. No panel cookie, tenant id or arbitrary URL is forwarded. */
final class AgentTestGateway
{
    public const MAX_BODY_BYTES = 16384;
    private readonly Closure $transport;
    public function __construct(?callable $transport = null) { $this->transport = Closure::fromCallable($transport ?? [PanelGateway::class, 'httpRequest']); }
    private static function invalid(int $status = 422): never { throw new ChatError('AGENT_TEST_INVALID', $status, 'Confira o link e os dados do teste.'); }
    private static function text(mixed $value,int $limit):string { if(!is_string($value))return '';preg_match('/\A.{0,'.$limit.'}/us',$value,$match);return $match[0]??''; }
    private static function url(mixed $raw): string {
        if (!is_string($raw) || strlen($raw) > 2048 || preg_match('/[\x00-\x20\x7f]/', $raw)) return '';
        $u = parse_url($raw); return is_array($u) && ($u['scheme'] ?? '') === 'https' && !isset($u['user']) && !isset($u['pass']) && !isset($u['port']) ? $raw : '';
    }
    private static function photos(mixed $raw): array {
        $result=[]; foreach (is_array($raw) ? array_slice($raw, 0, 12) : [] as $photo) if (is_array($photo) && ($url=self::url($photo['url']??null)) !== '') $result[]=['url'=>$url,'caption'=>self::text($photo['caption']??'',240)]; return $result;
    }
    private static function booking(mixed $raw): ?array {
        if (!is_array($raw) || ($raw['provider']??'') !== 'artax' || ($raw['readOnly']??false) !== true || ($raw['currency']??'') !== 'BRL' || !is_array($raw['rates']??null) || count($raw['rates'])>12) return null;
        $result=array_intersect_key($raw,array_flip(['provider','readOnly','currency','confirmationMode','arrival','departure','adults','kids','ages','nights','available','checkedAt','expiresAt','notice']));$result['rates']=[];
        foreach ($raw['rates'] as $rate) {
            if (!is_array($rate) || !is_int($rate['totalCents']??null) || $rate['totalCents']<0) continue;
            $url=self::url($rate['reservationUrl']??null);$host=parse_url($url,PHP_URL_HOST);
            if (!is_string($host) || !str_ends_with($host,'.artaxnet.com')) continue;
            $safe=array_intersect_key($rate,array_flip(['roomId','rateplanId','roomName','rateplanName','totalCents','availableUnits','cancellationPolicy','prepaymentPolicy']));$safe['reservationUrl']=$url;
            $photos=self::photos(isset($rate['photo'])?[$rate['photo']]:[]);if($photos)$safe['photo']=$photos[0];$result['rates'][]=$safe;
        }
        return $result;
    }
    public function forward(array $server, string $body): array {
        $method=$server['REQUEST_METHOD']??'';if(!in_array($method,['GET','POST'],true))self::invalid(405);
        ChatGateway::requestOrigin($server,$method);
        if (($server['QUERY_STRING']??'')!=='' || strlen($body)>self::MAX_BODY_BYTES || (int)($server['CONTENT_LENGTH']??0)>self::MAX_BODY_BYTES) self::invalid();
        $token=$server['HTTP_X_AGENT_TEST_TOKEN']??'';if(!is_string($token)||!preg_match('/^[A-Za-z0-9_-]{10,300}\.[A-Za-z0-9_-]{43}$/D',$token))self::invalid(404);
        if($method==='GET'&&$body!=='')self::invalid();
        if($method==='POST'){
            if(strtolower(trim(explode(';',(string)($server['CONTENT_TYPE']??''))[0]))!=='application/json')self::invalid(415);
            try{$data=json_decode($body,true,20,JSON_THROW_ON_ERROR);}catch(Throwable){self::invalid();}
            if(!is_array($data)||!in_array($data['action']??null,['message','quote'],true)||array_diff(array_keys($data),$data['action']==='message'?['action','message','history','requestId']:['action','stay']))self::invalid();
        }
        $headers=['Accept: application/json','Origin: '.BackendConfig::publicOrigin(),'X-Agent-Test-Token: '.$token];if($method==='POST')$headers[]='Content-Type: application/json';
        try{$raw=($this->transport)($method,BackendConfig::endpoint('/api/piria/agent-test'),$method==='POST'?$body:null,$headers,65536);}catch(Throwable){throw new ChatError('AGENT_TEST_UNAVAILABLE',503,'Não foi possível conectar ao agente agora. Tente novamente em instantes.');}
        $status=$raw['status']??0;
        if($status!==200){$safeStatus=in_array($status,[400,403,404,409,422,429],true)?$status:503;throw new ChatError('AGENT_TEST_UNAVAILABLE',$safeStatus,$status===404?'Este link de teste está indisponível ou expirou. Peça um novo link à equipe.':($status===429?'Aguarde um pouco para continuar o teste.':'Não foi possível concluir agora. Confira os dados ou tente novamente.'));}
        if(!is_string($raw['body']??null)||strlen($raw['body'])>65536||!str_starts_with(strtolower($raw['type']??''),'application/json'))self::invalid(503);
        try{$value=json_decode($raw['body'],true,24,JSON_THROW_ON_ERROR);}catch(Throwable){self::invalid(503);}
        if(!is_array($value))self::invalid(503);
        if($method==='GET'){
            if(!is_string($value['name']??null))self::invalid(503);
            $logo=$value['logo']??null;return ['name'=>self::text($value['name'],160),'mode'=>(string)($value['mode']??''),'logo'=>is_array($logo)&&self::url($logo['url']??null)!==''?['url'=>self::url($logo['url']),'displayTone'=>($logo['displayTone']??'')==='dark'?'dark':'light']:null,'photos'=>self::photos($value['photos']??[]),'bookingAvailable'=>($value['bookingAvailable']??false)===true,'expiresAt'=>(string)($value['expiresAt']??'')];
        }
        $result=[];if(isset($value['reply'])&&is_string($value['reply'])&&strlen($value['reply'])<=18000)$result['reply']=$value['reply'];
        if(isset($value['requestId'])&&is_string($value['requestId']))$result['requestId']=substr($value['requestId'],0,128);
        if(isset($value['photos']))$result['photos']=self::photos($value['photos']);
        $booking=self::booking($value['booking']??null);if($booking!==null)$result['booking']=$booking;
        if(!$result)self::invalid(503);return $result;
    }
}
