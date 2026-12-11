<?php
declare(strict_types=1);
namespace PiriTour;
require_once __DIR__.'/BackendConfig.php';
final class BookingGateway
{
    public const BUSINESS='tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342';
    private static function text(string $value,int $limit): string { return implode('',array_slice(preg_split('//u',$value,-1,PREG_SPLIT_NO_EMPTY)?:[],0,$limit)); }
    private static function invalid(): ChatError { return new ChatError('BOOKING_UNAVAILABLE',503,'Não foi possível consultar a reserva agora. Tente novamente.'); }
    public static function descriptor(mixed $source): ?array {
        if(!is_array($source)||($source['id']??'')!==self::BUSINESS||($source['isPartner']??false)!==true||($source['category']??'')!=='hospedagem')return null;
        $b=$source['booking']??null;
        if(!is_array($b)||($b['confirmationMode']??'')!=='piria_inline'||!is_bool($b['bookingEnabled']??null)||!in_array($b['state']??'', ['ready','awaiting_catalogue','awaiting_commercial_validation'],true))return null;
        return ['confirmationMode'=>'piria_inline','availabilityQueryAvailable'=>false,'bookingEnabled'=>$b['bookingEnabled'],'state'=>$b['state']];
    }
    public static function sanitize(array $data): array {
        if(($data['businessId']??'')!==self::BUSINESS)throw self::invalid();
        if(isset($data['confirmationMode'])) {
            $b=self::descriptor(['id'=>self::BUSINESS,'category'=>'hospedagem','isPartner'=>true,'booking'=>$data]);if(!$b)throw self::invalid();
            return ['businessId'=>self::BUSINESS,'name'=>'Serra do Juá',...$b];
        }
        $stay=$data['stay']??null;$offer=$data['offer']??null;
        if(!is_array($stay)||!is_array($offer)||!is_string($stay['arrival']??null)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$stay['arrival'])||!is_string($stay['departure']??null)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$stay['departure'])||!is_int($stay['adults']??null)||!is_int($stay['kids']??null)||!is_array($stay['ages']??null)||!array_is_list($stay['ages'])||count($stay['ages'])!==$stay['kids']||$stay['adults']<1||$stay['adults']>30||$stay['kids']<0||$stay['kids']>10)throw self::invalid();
        foreach($stay['ages'] as $age)if(!is_int($age)||$age<0||$age>17)throw self::invalid();
        foreach(['roomTypeId','rateplanId','amountCents'] as $key)if(!is_int($offer[$key]??null)||$offer[$key]<1)throw self::invalid();
        if($offer['amountCents']>100000000||($offer['currency']??'')!=='BRL'||!is_string($offer['name']??null)||trim($offer['name'])===''||!is_string($offer['cancellationPolicy']??null)||trim($offer['cancellationPolicy'])===''||!is_string($offer['prepaymentPolicy']??null)||trim($offer['prepaymentPolicy'])==='')throw self::invalid();
        $cleanOffer=['roomTypeId'=>$offer['roomTypeId'],'rateplanId'=>$offer['rateplanId'],'amountCents'=>$offer['amountCents'],'currency'=>'BRL'];
        foreach(['name'=>160,'rateplanName'=>160,'cancellationPolicy'=>1500,'prepaymentPolicy'=>1500] as $key=>$max)$cleanOffer[$key]=is_string($offer[$key]??null)?self::text($offer[$key],$max):'';
        $out=['businessId'=>self::BUSINESS,'stay'=>array_intersect_key($stay,array_flip(['arrival','departure','adults','kids','ages'])),'offer'=>$cleanOffer];
        foreach(['quoteToken','sessionToken'] as $key)if(isset($data[$key])){if(!is_string($data[$key])||strlen($data[$key])>6000||!preg_match('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/D',$data[$key]))throw self::invalid();$out[$key]=$data[$key];}
        if(isset($data['quoteToken'])) { foreach(['checkedAt','expiresAt'] as $key){if(!is_string($data[$key]??null)||strtotime($data[$key])===false)throw self::invalid();$out[$key]=$data[$key];}return $out; }
        if(!is_string($data['id']??null)||!preg_match('/^[a-f0-9-]{36}$/iD',$data['id'])||!in_array($data['state']??'', ['quoted','booking_creating','booking_verifying','booking_registered','booking_failed','booking_review','booking_uncertain','pix_creating','pix_recording','pix_ready','pix_failed','pix_uncertain'],true)||!is_string($data['reference']??null)||!is_bool($data['paymentReceived']??null))throw self::invalid();
        $out+=['id'=>$data['id'],'state'=>$data['state'],'reference'=>self::text($data['reference'],100),'paymentReceived'=>$data['paymentReceived'],'pmsBookingId'=>is_string($data['pmsBookingId']??null)?self::text($data['pmsBookingId'],100):null,'pix'=>null,'qrImage'=>null,'pixExpiresAt'=>is_string($data['pixExpiresAt']??null)?self::text($data['pixExpiresAt'],50):null];
        if(is_string($data['pix']??null)&&strlen($data['pix'])>=30&&strlen($data['pix'])<=2000&&!preg_match('/[\x00-\x1f\x7f]/',$data['pix'])&&is_string($data['qrImage']??null)&&strlen($data['qrImage'])<=150000&&preg_match('~^data:image/png;base64,[A-Za-z0-9+/=]+$~D',$data['qrImage'])){$out['pix']=$data['pix'];$out['qrImage']=$data['qrImage'];}
        return $out;
    }
    public static function request(?array $selection,string $origin,?callable $transport=null): array {
        $method=$selection===null?'GET':'POST';
        if($selection!==null) {
            $fields=['quote'=>['businessId','action','stay'],'start'=>['businessId','action','quoteToken'],'reserve'=>['businessId','action','sessionToken','guest','acceptedTerms'],'pix'=>['businessId','action','sessionToken','confirmPayment'],'status'=>['businessId','action','sessionToken']];
            $allowed=$fields[$selection['action']??'']??null;
            if(($selection['businessId']??'')!==self::BUSINESS||!$allowed||array_diff(array_keys($selection),$allowed)||array_diff($allowed,array_keys($selection)))throw new ChatError('BOOKING_INVALID',422,'Confira os dados da reserva.');
        }
        $url=BackendConfig::endpoint('/api/piria/booking').($selection===null?'?businessId='.self::BUSINESS:'');
        $body=$selection===null?null:json_encode($selection,JSON_THROW_ON_ERROR);
        $headers=array_merge(['Accept: application/json','Content-Type: application/json','Origin: '.(BackendConfig::bridgeKey()!==''?BackendConfig::publicOrigin():$origin)],BackendConfig::headers());
        if($transport)$response=$transport($method,$url,$body,$headers);
        else {
            $context=stream_context_create(['http'=>['method'=>$method,'header'=>implode("\r\n",$headers)."\r\n",'content'=>$body??'','follow_location'=>0,'max_redirects'=>0,'ignore_errors'=>true,'timeout'=>25],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false]]);
            $stream=@fopen($url,'rb',false,$context);if(!$stream)throw self::invalid();
            try{$bytes=stream_get_contents($stream,196609);$meta=stream_get_meta_data($stream);$status=0;foreach($meta['wrapper_data']??[] as $h)if(preg_match('~^HTTP/\S+\s+(\d{3})~',$h,$m))$status=(int)$m[1];if($bytes===false||strlen($bytes)>196608||$meta['timed_out'])throw self::invalid();$response=['status'=>$status,'body'=>$bytes];}finally{fclose($stream);}
        }
        if(!is_string($response['body']??null)||strlen($response['body'])>196608)throw self::invalid();
        $data=json_decode($response['body'],true,24,JSON_THROW_ON_ERROR);
        if(($response['status']??0)!==200){
            $messages=['SERRA_BOOKING_NOT_READY'=>'O Serra do Juá ainda está preparando as acomodações e tarifas para reservas pela PirIA. Nenhuma reserva ou cobrança foi criada.','SERRA_NO_AVAILABILITY'=>'Não encontramos acomodação para estas datas e hóspedes. Experimente outra data.','SERRA_PRICE_CHANGED'=>'As condições mudaram. Consulte novamente antes de continuar.','SERRA_SESSION_EXPIRED'=>'Esta consulta expirou. Consulte as datas novamente.','SERRA_BOOKING_INVALID'=>'Confira os dados da reserva.'];
            $code=is_array($data)?($data['code']??''):'';if(isset($messages[$code]))throw new ChatError($code,$code==='SERRA_BOOKING_INVALID'?422:409,$messages[$code]);throw self::invalid();
        }
        if(!is_array($data))throw self::invalid();return self::sanitize($data);
    }
}
