<?php
declare(strict_types=1);

namespace PiriTour;

use Closure;
use RuntimeException;
use Throwable;

require_once __DIR__ . '/BackendConfig.php';
require_once __DIR__ . '/ExperienceGateway.php';
require_once __DIR__ . '/BookingGateway.php';
require_once __DIR__ . '/CatalogueGateway.php';

final class ChatError extends RuntimeException
{
    public function __construct(public readonly string $publicCode, public readonly int $httpStatus, string $message, public readonly int $retryAfterSeconds = 0)
    {
        parent::__construct($message);
    }
}

/** Fixed public-chat proxy. No model credential or conversation is stored here. */
final class ChatGateway
{
    public const ENDPOINT = BackendConfig::DEFAULT_BASE_URL . '/api/piria/chat';
    public const LOCAL_ENDPOINT = 'http://127.0.0.1:8093/api/piria/chat';
    public const MAX_BODY_BYTES = 16384;
    private const MAX_RESPONSE_BYTES = 262144;
    private const MAX_RATE_BYTES = 131072;
    private const CATEGORIES = ['hospedagem', 'gastronomia', 'passeios', 'compras', 'servicos'];
    private readonly string $endpoint;
    private readonly string $rateDirectory;
    private readonly Closure $transport;
    private readonly Closure $clock;

    public function __construct(?string $endpoint = null, ?string $rateDirectory = null, ?callable $transport = null, ?callable $clock = null)
    {
        $destination = $endpoint ?? (getenv('PIRITOUR_CHAT_BACKEND') ?: BackendConfig::endpoint('/api/piria/chat'));
        if (!BackendConfig::allowedEndpoint($destination, '/api/piria/chat')) throw self::unavailable();
        $this->endpoint = $destination;
        $directory = $rateDirectory ?? rtrim(sys_get_temp_dir(), '/\\') . '/piritour-chat-rate-' . substr(hash('sha256', __DIR__), 0, 12);
        if (!preg_match('~^(?:[A-Za-z]:[\\\\/]|/)~', $directory)) throw self::unavailable();
        $this->rateDirectory = rtrim($directory, '/\\');
        $this->transport = Closure::fromCallable($transport ?? [self::class, 'httpRequest']);
        $this->clock = Closure::fromCallable($clock ?? static fn (): int => time());
    }

    /** Only trusted server host/scheme determine the forwarded origin. */
    public static function requestOrigin(array $server, string $method): string
    {
        $host = strtolower(is_string($server['HTTP_HOST'] ?? null) ? $server['HTTP_HOST'] : '');
        $secure = in_array(strtolower((string) ($server['HTTPS'] ?? '')), ['on', '1'], true)
            || ($server['REQUEST_SCHEME'] ?? '') === 'https';
        $origin = ($secure ? 'https://' : 'http://') . $host;
        if ($secure && str_ends_with($origin, ':443')) $origin = substr($origin, 0, -4);
        if (!in_array($origin, BackendConfig::allowedOrigins(), true)) throw self::originRejected();
        $supplied = $server['HTTP_ORIGIN'] ?? null;
        if (($method !== 'GET' && !is_string($supplied)) || ($supplied !== null && $supplied !== $origin)) throw self::originRejected();
        return $origin;
    }

    /** @return array{message:string,history:array} */
    public static function validatePayload(mixed $raw): array
    {
        if (!is_array($raw) || array_is_list($raw) || array_diff(array_keys($raw), ['message', 'history', 'focusBusinessId', 'discoverPartners','requestId'])) throw self::invalid();
        $message = self::text($raw['message'] ?? null, 1000, true);
        $history = $raw['history'] ?? [];
        if (!is_array($history) || !array_is_list($history) || count($history) > 8) throw self::invalid();
        $safe = [];
        foreach ($history as $entry) {
            if (!is_array($entry) || array_diff(array_keys($entry), ['role', 'content']) || !in_array($entry['role'] ?? null, ['user', 'assistant'], true)) throw self::invalid();
            $safe[] = ['role' => $entry['role'], 'content' => self::text($entry['content'] ?? null, 2000, true)];
        }
        $result = ['message' => $message, 'history' => $safe];
        if (array_key_exists('requestId',$raw)) { if (!is_string($raw['requestId']) || !preg_match('/^web_[a-f0-9]{32}$/D',$raw['requestId'])) throw self::invalid(); $result['requestId']=$raw['requestId']; }
        if (array_key_exists('focusBusinessId', $raw)) {
            if (!is_string($raw['focusBusinessId']) || !preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $raw['focusBusinessId'])) throw self::invalid();
            $result['focusBusinessId'] = $raw['focusBusinessId'];
        }
        if (array_key_exists('discoverPartners', $raw)) {
            if (!is_bool($raw['discoverPartners'])) throw self::invalid();
            $result['discoverPartners'] = $raw['discoverPartners'];
        }
        if (strlen(json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)) > self::MAX_BODY_BYTES) throw self::tooLarge();
        return $result;
    }

    public function status(string $origin): array
    {
        $raw = $this->request('GET', null, $origin);
        if (!is_bool($raw['available'] ?? null) || ($raw['provider'] ?? '') !== 'deepseek') throw self::unavailable();
        return ['available' => $raw['available'], 'provider' => 'deepseek', 'limits' => ['maxMessageChars' => 1000, 'maxHistoryMessages' => 8]];
    }

    public function chat(mixed $payload, string $origin, string $clientIp): array
    {
        $payload = self::validatePayload($payload);
        self::assertOrigin($origin);
        $this->reserveRate($clientIp);
        $raw = $this->request('POST', $payload, $origin);
        try {
            $reply = self::text($raw['reply'] ?? null, 6000, true);
            $sources = $raw['sources'] ?? [];
            if (($raw['provider'] ?? '') !== 'deepseek' || !is_array($sources) || !array_is_list($sources) || count($sources) > 4) throw self::unavailable();
            $sources = array_map([self::class, 'publicSource'], $sources);
            $result = ['reply' => $reply, 'sources' => $sources, 'provider' => 'deepseek'];
            if (in_array($raw['projectTopic'] ?? null, ['overview','full','city','visitor','business','lodging','shop','food','details','pricing','integration','guest','feedback','sources'], true)) {
                $result['projectTopic'] = $raw['projectTopic'];
            }
            if (isset($raw['research'])) {
                $research=$raw['research'];
                if (!is_array($research) || !in_array($research['status']??null,['researched','reused','empty','unavailable','ineligible','revoked'],true) || !is_int($research['elapsedMs']??null) || $research['elapsedMs']<0 || $research['elapsedMs']>60000 || !is_int($research['references']??null) || $research['references']<0 || $research['references']>3) throw self::unavailable();
                $result['research']=array_intersect_key($research,array_flip(['status','elapsedMs','references']));
                if(isset($research['answeredInMs'])) { if(!is_int($research['answeredInMs'])||$research['answeredInMs']<0||$research['answeredInMs']>60000)throw self::unavailable();$result['research']['answeredInMs']=$research['answeredInMs']; }
            }
            if (array_key_exists('focusedBusinessId', $raw)) {
                $focus = $raw['focusedBusinessId'];
                if ($focus !== null && (!is_string($focus) || !in_array($focus, array_column($sources, 'id'), true))) throw self::unavailable();
                $result['focusedBusinessId'] = $focus;
            }
            if (isset($raw['knowledgeSources'])) {
                $knowledge = $raw['knowledgeSources'];
                if (!is_array($knowledge) || !array_is_list($knowledge) || count($knowledge) > 4) throw self::unavailable();
                $today = (new \DateTimeImmutable('@' . ($this->clock)()))->setTimezone(new \DateTimeZone('America/Sao_Paulo'))->format('Y-m-d');
                $result['knowledgeSources'] = array_map(static function ($entry) use ($today): array {
                    if (!is_array($entry) || !preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $entry['id'] ?? '') || self::stayDate($entry['validUntil'] ?? null)->format('Y-m-d') < $today) throw self::unavailable();
                    return ['id' => $entry['id'], 'title' => self::text($entry['title'] ?? null, 180, true), 'source' => self::text($entry['source'] ?? null, 500, true), 'validUntil' => $entry['validUntil']];
                }, $knowledge);
            }
            if (isset($raw['availability'])) $result['availability'] = self::publicAvailability($raw['availability'], $sources, ($this->clock)());
            if (isset($raw['bookingHandoff'])) {
                $handoff = $raw['bookingHandoff'];
                $hotel = $sources[0] ?? [];
                if (isset($raw['availability']) || !is_array($handoff) || count($sources) !== 1
                    || ($handoff['availabilityConfirmed'] ?? null) !== false
                    || ($handoff['businessId'] ?? '') !== $hotel['id']
                    || ($result['focusedBusinessId'] ?? '') !== $hotel['id']
                    || !($hotel['isPartner'] ?? false) || !($hotel['booking']['availabilityQueryAvailable'] ?? false)
                    || !preg_match('~^https://[a-z0-9-]+\.artaxnet\.com/?$~Di', $hotel['booking']['reservationUrl'] ?? '')) {
                    throw self::unavailable();
                }
                // Share validated search fields only. The UI builds the URL from the reviewed hotel.
                self::stayNights($handoff);
                $result['bookingHandoff'] = array_intersect_key($handoff, array_flip([
                    'businessId', 'arrival', 'departure', 'adults', 'kids', 'ages', 'availabilityConfirmed'
                ]));
            }
            if (isset($raw['experienceQuote'])) {
                $trusted=array_filter($sources,static fn($s)=>isset($s['experienceBooking'])&&$s['id']===($raw['experienceQuote']['businessId']??null));
                if(!$trusted) throw self::unavailable();
                $result['experienceQuote']=ExperienceGateway::sanitize($raw['experienceQuote'],true,'piria');
            }
        } catch (Throwable) { throw self::unavailable(); }
        return $result;
    }

    private function request(string $method, ?array $payload, string $origin): array
    {
        self::assertOrigin($origin);
        try {
            $body = $payload === null ? null : json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            $upstreamOrigin = BackendConfig::bridgeKey() !== '' ? BackendConfig::publicOrigin() : $origin;
            $response = ($this->transport)($method, $this->endpoint, $body, $upstreamOrigin, 30.0);
            if (!is_array($response) || !is_int($response['status'] ?? null)) throw self::unavailable();
            if ($response['status'] === 429) {
                $code = '';
                if (is_string($response['body'] ?? null) && strlen($response['body']) <= self::MAX_RESPONSE_BYTES
                    && is_string($response['type'] ?? null) && preg_match('~^application/json(?:\s*;|$)~i', $response['type'])) {
                    try { $limited = json_decode($response['body'], true, 16, JSON_THROW_ON_ERROR); $code = is_array($limited) ? ($limited['code'] ?? '') : ''; }
                    catch (Throwable) { /* Unknown upstream bodies never reach the browser. */ }
                }
                if ($code === 'CHAT_DAILY_LIMIT') {
                    $now = ($this->clock)();
                    $retry = max(1, (int) ((floor($now / 86400) + 1) * 86400 - $now));
                    throw new ChatError('CHAT_DAILY_LIMIT', 429, 'O limite de consultas deste período foi atingido. Aguarde a renovação do atendimento.', $retry);
                }
                if ($code === 'CHAT_BUSY') throw new ChatError('CHAT_BUSY', 429, 'A PirIA está atendendo outras pessoas. Tente novamente em alguns segundos.', 3);
                throw self::rateLimited();
            }
            if ($response['status'] !== 200) throw self::unavailable();
            if (!is_string($response['body'] ?? null) || strlen($response['body']) > self::MAX_RESPONSE_BYTES
                || !is_string($response['type'] ?? null) || !preg_match('~^application/json(?:\s*;|$)~i', $response['type'])) throw self::unavailable();
            $data = json_decode($response['body'], true, 24, JSON_THROW_ON_ERROR);
            if (!is_array($data) || array_is_list($data)) throw self::unavailable();
            return $data;
        } catch (ChatError $error) { throw $error; }
        catch (Throwable) { throw self::unavailable(); }
    }

    private static function publicSource(mixed $raw): array
    {
        if (!is_array($raw) || !is_string($raw['id'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $raw['id'])
            || !in_array($raw['category'] ?? null, self::CATEGORIES, true) || (isset($raw['publicationStatus']) && $raw['publicationStatus'] !== 'published')) throw self::unavailable();
        $result = ['id' => $raw['id'], 'name' => self::text($raw['name'] ?? null, 160, true), 'category' => $raw['category'],
            'summary' => self::text($raw['summary'] ?? '', 2400), 'address' => self::text($raw['address'] ?? '', 400), 'city' => 'Pirenópolis', 'state' => 'GO',
            'isPartner' => ($raw['isPartner'] ?? false) === true];
        foreach (['website', 'instagram', 'mapsUrl'] as $field) $result[$field] = self::safeUrl($raw[$field] ?? '');
        if(isset($raw['visitorInfo']))$result['visitorInfo']=self::text($raw['visitorInfo'],6000);
        $photos=[];
        foreach(is_array($raw['photos']??null)?$raw['photos']:[] as $photo){
            if(count($photos)>=12)break;
            if(!is_array($photo)||($photo['provider']??'')!=='official_website'||($photo['reviewStatus']??'')!=='approved'||($photo['displayAllowed']??false)!==true)continue;
            $url=self::safeUrl($photo['url']??'');$credit=is_string($photo['attribution']??null)?trim($photo['attribution']):'';
            if($url===''||$credit==='')continue;
            $photos[]=['url'=>$url,'caption'=>self::text($photo['caption']??'',240),'attribution'=>self::text($credit,500),'provider'=>'official_website','reviewStatus'=>'approved','displayAllowed'=>true];
        }
        if($photos)$result['photos']=$photos;
        $logo=$result['isPartner']?CatalogueGateway::safeLogo($raw['logo']??null,$result['id']):null;
        if($logo!==null)$result['logo']=$logo;
        $experience=ExperienceGateway::descriptor($raw);
        if($experience!==null) $result['experienceBooking']=$experience;
        $booking = $raw['booking'] ?? null;
        $inlineBooking=BookingGateway::descriptor($raw);
        if($inlineBooking!==null)$result['booking']=$inlineBooking;
        $trustedExternal=is_array($booking)&&($booking['trustedExternalCheckout']??false)===true&&($booking['testOnly']??false)===true&&$result['id']==='diretorio-pousada-serra-do-jua';
        if (($result['isPartner']||$trustedExternal) && $result['category'] === 'hospedagem' && is_array($booking) && !array_is_list($booking)
            && ($booking['confirmationMode'] ?? '') === 'external_motor' && is_bool($booking['availabilityQueryAvailable'] ?? null)) {
            $url = self::safeUrl($booking['reservationUrl'] ?? '');
            $parts = parse_url($url); $website = parse_url($result['website']);
            $host = strtolower($parts['host'] ?? '');
            // The upstream is fixed, but booking destinations are still tied to the
            // published official site or the supported external motor.
            $externalUrl='https://piritur.com.br/piria/reservar/?businessId=diretorio-pousada-serra-do-jua';
            if ($url !== '' && !isset($parts['port']) && (($trustedExternal&&$url===$externalUrl)||($result['isPartner']&&(str_ends_with($host, '.artaxnet.com')
                || ($host !== '' && $host === strtolower($website['host'] ?? '') && !isset($website['port'])))))) {
                $result['booking'] = ['reservationUrl' => $url, 'availabilityQueryAvailable' => $booking['availabilityQueryAvailable'], 'confirmationMode' => 'external_motor',...($trustedExternal?['trustedExternalCheckout'=>true,'testOnly'=>true]:[])];
            }
        }
        return $result;
    }

    private static function stayNights(array $raw): int
    {
        if (!is_int($raw['adults'] ?? null) || $raw['adults'] < 1 || $raw['adults'] > 30
            || !is_int($raw['kids'] ?? null) || $raw['kids'] < 0 || $raw['kids'] > 10
            || !is_array($raw['ages'] ?? null) || !array_is_list($raw['ages']) || count($raw['ages']) !== $raw['kids']) throw self::unavailable();
        foreach ($raw['ages'] as $age) if (!is_int($age) || $age < 0 || $age > 17) throw self::unavailable();
        $arrival = self::stayDate($raw['arrival'] ?? null);
        $departure = self::stayDate($raw['departure'] ?? null);
        $nights = (int) (($departure->getTimestamp() - $arrival->getTimestamp()) / 86400);
        if ($nights < 1 || $nights > 30) throw self::unavailable();
        return $nights;
    }

    /** A read-only quote belongs to one returned official source, never a tenant id. */
    private static function publicAvailability(mixed $raw, array $sources, int $now): array
    {
        if (!is_array($raw) || array_is_list($raw)) throw self::unavailable();
        $source = null;
        foreach ($sources as $candidate) if ($candidate['id'] === ($raw['businessId'] ?? null)) $source = $candidate;
        if ($source === null || !isset($source['booking']) || !$source['booking']['availabilityQueryAvailable']
            || ($raw['reservationUrl'] ?? '') !== $source['booking']['reservationUrl'] || ($raw['currency'] ?? '') !== 'BRL'
            || !is_bool($raw['available'] ?? null)
            || !is_array($raw['rates'] ?? null) || !array_is_list($raw['rates']) || count($raw['rates']) > 4
            || $raw['available'] !== (count($raw['rates']) > 0)) throw self::unavailable();
        $nights = self::stayNights($raw);
        if (($raw['nights'] ?? null) !== $nights) throw self::unavailable();
        $checkedAt = self::quoteTimestamp($raw['checkedAt'] ?? null); $expiresAt = self::quoteTimestamp($raw['expiresAt'] ?? null);
        if ($checkedAt > $now + 1 || $checkedAt < $now - 300 || $expiresAt <= $now || $expiresAt > $checkedAt + 300) throw self::unavailable();
        $rates = [];
        foreach ($raw['rates'] as $rate) {
            if (!is_array($rate) || array_is_list($rate) || !is_int($rate['totalCents'] ?? null) || $rate['totalCents'] < 1 || $rate['totalCents'] > 100000000) throw self::unavailable();
            $publicRate = ['roomName' => self::text($rate['roomName'] ?? null, 160, true), 'rateplanName' => self::text($rate['rateplanName'] ?? null, 160, true), 'totalCents' => $rate['totalCents']];
            // Forward only a numeric category from a verified read-only quote.
            // The browser derives the search link from the approved partner URL.
            if (($raw['provider'] ?? '') === 'artax' && ($raw['readOnly'] ?? false) === true
                && ($source['isPartner'] ?? false) === true && ($source['booking']['confirmationMode'] ?? '') === 'external_motor'
                && preg_match('/^[a-z0-9-]+\.artaxnet\.com$/Di', (string) parse_url($source['booking']['reservationUrl'], PHP_URL_HOST))
                && is_string($rate['roomId'] ?? null) && preg_match('/^[1-9]\d{0,17}$/D', $rate['roomId'])) {
                $publicRate['roomId'] = $rate['roomId'];
            }
            $rates[] = $publicRate;
        }
        $totalOffers = $raw['totalOffers'] ?? count($rates);
        if (!is_int($totalOffers) || $totalOffers < count($rates) || $totalOffers > 200 || ($totalOffers > 0) !== $raw['available']) throw self::unavailable();
        return ['businessId' => $source['id'], 'name' => $source['name'], 'currency' => 'BRL', 'arrival' => $raw['arrival'], 'departure' => $raw['departure'],
            'adults' => $raw['adults'], 'kids' => $raw['kids'], 'ages' => $raw['ages'], 'nights' => $nights, 'available' => $raw['available'], 'rates' => $rates,
            'checkedAt' => $raw['checkedAt'], 'expiresAt' => $raw['expiresAt'], 'reservationUrl' => $source['booking']['reservationUrl'], 'totalOffers' => $totalOffers];
    }

    private static function stayDate(mixed $value): \DateTimeImmutable
    {
        if (!is_string($value) || !preg_match('/^20\d{2}-\d{2}-\d{2}$/D', $value)) throw self::unavailable();
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
        if (!$date || $date->format('Y-m-d') !== $value) throw self::unavailable();
        return $date;
    }

    private static function quoteTimestamp(mixed $value): int
    {
        if (!is_string($value) || !preg_match('/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/D', $value)) throw self::unavailable();
        $timestamp = strtotime($value);
        if ($timestamp === false) throw self::unavailable();
        return $timestamp;
    }

    private static function safeUrl(mixed $value): string
    {
        if (!is_string($value) || strlen($value) > 2048 || !filter_var($value, FILTER_VALIDATE_URL)) return '';
        $parts = parse_url($value); $host = strtolower(rtrim($parts['host'] ?? '', '.'));
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass'])
            || !preg_match('/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/D', $host)
            || filter_var(trim($host, '[]'), FILTER_VALIDATE_IP) || preg_match('/\.(?:localhost|local|internal)$/D', $host)) return '';
        return $value;
    }

    private static function text(mixed $value, int $maximum, bool $required = false): string
    {
        if (!is_string($value) || strlen($value) > $maximum * 4 || preg_match('//u', $value) !== 1
            || preg_match_all('/./us', $value) > $maximum || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value)) throw self::invalid();
        $value = trim($value);
        if ($required && $value === '') throw self::invalid();
        return $value;
    }

    /** Reserve before the HTTP request, including when the upstream later fails. */
    private function reserveRate(string $clientIp): void
    {
        if (!is_dir($this->rateDirectory) && !@mkdir($this->rateDirectory, 0700, true) && !is_dir($this->rateDirectory)) throw self::unavailable();
        $directory = realpath($this->rateDirectory);
        $public = realpath(dirname(__DIR__) . '/public');
        $documentRoot = is_string($_SERVER['DOCUMENT_ROOT'] ?? null) ? realpath($_SERVER['DOCUMENT_ROOT']) : false;
        foreach (array_filter([$public, $documentRoot]) as $root) {
            $resolved = strtolower(str_replace('\\', '/', $directory ?: '')); $prefix = strtolower(str_replace('\\', '/', $root));
            if ($resolved === $prefix || str_starts_with($resolved, $prefix . '/')) throw self::unavailable();
        }
        if ($directory === false || !is_writable($directory)) throw self::unavailable();
        $path = $directory . '/rate.json';
        $handle = @fopen($path, 'c+b');
        if ($handle === false) throw self::unavailable();
        try {
            if (!flock($handle, LOCK_EX | LOCK_NB)) throw self::unavailable();
            @chmod($path, 0600);
            $stat = fstat($handle);
            if ($stat === false || $stat['size'] > self::MAX_RATE_BYTES) throw self::unavailable();
            $bytes = stream_get_contents($handle);
            if ($bytes === false) throw self::unavailable();
            $entries = $bytes === '' ? [] : json_decode($bytes, true, 8, JSON_THROW_ON_ERROR);
            if (!is_array($entries) || count($entries) > 512) throw self::unavailable();
            $now = ($this->clock)();
            if (!is_int($now) || $now < 0) throw self::unavailable();
            foreach ($entries as $key => $entry) {
                if (!is_array($entry) || !is_int($entry['start'] ?? null) || !is_int($entry['count'] ?? null) || $entry['count'] < 1 || $entry['count'] > 8) throw self::unavailable();
                if ($now - $entry['start'] >= 60) unset($entries[$key]);
            }
            $key = hash('sha256', filter_var($clientIp, FILTER_VALIDATE_IP) ? $clientIp : 'unknown-client');
            $entry = $entries[$key] ?? ['start' => $now, 'count' => 0];
            if ($entry['count'] >= 8) throw self::rateLimited();
            if (!isset($entries[$key]) && count($entries) >= 512) throw self::rateLimited();
            $entries[$key] = ['start' => $entry['start'], 'count' => $entry['count'] + 1];
            $json = json_encode($entries, JSON_THROW_ON_ERROR);
            rewind($handle);
            if (!ftruncate($handle, 0) || fwrite($handle, $json) !== strlen($json) || !fflush($handle)) throw self::unavailable();
        } catch (ChatError $error) { throw $error; }
        catch (Throwable) { throw self::unavailable(); }
        finally { flock($handle, LOCK_UN); fclose($handle); }
    }

    /** No redirects, retries, cookies or authorization headers are used by PHP. */
    public static function httpRequest(string $method, string $url, ?string $body, string $origin, float $timeout): array
    {
        if (!BackendConfig::allowedEndpoint($url, '/api/piria/chat') || !in_array($method, ['GET', 'POST'], true)) throw self::unavailable();
        self::assertOrigin($origin);
        $timeout = max(.1, min(30, $timeout));
        if (BackendConfig::bridgeKey() !== '') $origin = BackendConfig::publicOrigin();
        $headers = array_merge(['Accept: application/json', 'Origin: ' . $origin, 'User-Agent: PiriTour-Chat/1.0'], BackendConfig::headers());
        if ($method === 'POST') $headers[] = 'Content-Type: application/json';
        if (function_exists('curl_init')) {
            $received = ''; $overflow = false; $handle = curl_init($url);
            $options = [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_FOLLOWLOCATION => false, CURLOPT_MAXREDIRS => 0,
                CURLOPT_PROTOCOLS => $url === self::LOCAL_ENDPOINT ? CURLPROTO_HTTP : CURLPROTO_HTTPS,
                CURLOPT_CONNECTTIMEOUT_MS => 3000, CURLOPT_TIMEOUT_MS => (int) ($timeout * 1000), CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
                CURLOPT_HTTPHEADER => $headers, CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$received, &$overflow): int {
                    if (strlen($received) + strlen($chunk) > self::MAX_RESPONSE_BYTES) { $overflow = true; return 0; }
                    $received .= $chunk; return strlen($chunk);
                }];
            if ($body !== null) $options[CURLOPT_POSTFIELDS] = $body;
            curl_setopt_array($handle, $options);
            try {
                if (curl_exec($handle) === false || $overflow) throw self::unavailable();
                return ['status' => (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE), 'type' => (string) curl_getinfo($handle, CURLINFO_CONTENT_TYPE), 'body' => $received];
            } finally { curl_close($handle); }
        }
        if ($url !== self::LOCAL_ENDPOINT && !extension_loaded('openssl')) throw self::unavailable();
        $context = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers) . "\r\n", 'content' => $body ?? '',
            'follow_location' => 0, 'max_redirects' => 0, 'ignore_errors' => true, 'timeout' => $timeout],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'allow_self_signed' => false]]);
        $started = microtime(true); $stream = @fopen($url, 'rb', false, $context);
        if ($stream === false) throw self::unavailable();
        try {
            $received = ''; $status = 0; $type = '';
            foreach ((stream_get_meta_data($stream)['wrapper_data'] ?? []) as $header) {
                if (preg_match('~^HTTP/\S+\s+(\d{3})~', $header, $parts)) $status = (int) $parts[1];
                if (stripos($header, 'Content-Type:') === 0) $type = trim(substr($header, 13));
            }
            while (!feof($stream)) {
                $remaining = $timeout - (microtime(true) - $started);
                if ($remaining <= 0) throw self::unavailable();
                stream_set_timeout($stream, (int) $remaining, (int) (($remaining - (int) $remaining) * 1000000));
                $chunk = fread($stream, 16384);
                if ($chunk === false || stream_get_meta_data($stream)['timed_out'] || strlen($received) + strlen($chunk) > self::MAX_RESPONSE_BYTES) throw self::unavailable();
                $received .= $chunk;
            }
            return ['status' => $status, 'type' => $type, 'body' => $received];
        } finally { fclose($stream); }
    }

    private static function assertOrigin(string $origin): void { if (!in_array($origin, BackendConfig::allowedOrigins(), true)) throw self::originRejected(); }
    public static function invalid(): ChatError { return new ChatError('INVALID_CHAT_MESSAGE', 422, 'Confira o texto da mensagem e tente novamente.'); }
    public static function tooLarge(): ChatError { return new ChatError('CHAT_MESSAGE_TOO_LARGE', 413, 'A mensagem ficou longa demais. Envie um texto menor.'); }
    public static function unavailable(): ChatError { return new ChatError('CHAT_TEMPORARILY_UNAVAILABLE', 503, 'A PirIA não conseguiu responder agora. Tente novamente em instantes.'); }
    private static function rateLimited(): ChatError { return new ChatError('CHAT_RATE_LIMITED', 429, 'Aguarde um minuto antes de enviar outra mensagem.', 60); }
    private static function originRejected(): ChatError { return new ChatError('CHAT_ORIGIN_REJECTED', 403, 'Abra a conversa na página da PirIA.'); }
}
