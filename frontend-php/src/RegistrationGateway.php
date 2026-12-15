<?php
declare(strict_types=1);
namespace PiriTour;

use Closure;
use RuntimeException;
use Throwable;

require_once __DIR__ . '/BackendConfig.php';

final class RegistrationError extends RuntimeException
{
    public function __construct(public readonly string $publicCode, public readonly int $httpStatus, string $message) { parent::__construct($message); }
}

/** Fixed registration endpoint. Neither customer data nor bearer tokens are saved in PHP. */
final class RegistrationGateway
{
    public const ENDPOINT = BackendConfig::DEFAULT_BASE_URL . '/api/piria/registration';
    public const LOCAL_ENDPOINT = 'http://127.0.0.1:8093/api/piria/registration';
    public const MAX_BYTES = 24576;
    private readonly string $endpoint;
    private readonly Closure $transport;
    public function __construct(?string $endpoint = null, ?callable $transport = null)
    {
        $this->endpoint = $endpoint ?? (getenv('PIRITUR_REGISTRATION_BACKEND') ?: BackendConfig::endpoint('/api/piria/registration'));
        if (!BackendConfig::allowedEndpoint($this->endpoint, '/api/piria/registration')) throw self::unavailable();
        $this->transport = Closure::fromCallable($transport ?? [self::class, 'httpRequest']);
    }
    public static function unavailable(): RegistrationError { return new RegistrationError('REGISTRATION_UNAVAILABLE', 503, 'Não foi possível conectar ao cadastro. Tente novamente em instantes.'); }
    private static function invalid(): RegistrationError { return new RegistrationError('REGISTRATION_INVALID', 422, 'Confira os dados do formulário.'); }
    private static function validToken(string $token): bool
    {
        if (!preg_match('/^[A-Za-z0-9_-]{43}$/D', $token)) return false;
        $decoded = base64_decode(strtr($token, '-_', '+/') . '=', true);
        return is_string($decoded) && strlen($decoded) === 32 && rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') === $token;
    }
    private static function validInstant(mixed $value): bool
    {
        if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/D', $value)) return false;
        $format = str_contains($value, '.') ? 'Y-m-d\TH:i:s.v\Z' : 'Y-m-d\TH:i:s\Z';
        $date = \DateTimeImmutable::createFromFormat('!' . $format, $value, new \DateTimeZone('UTC'));
        return $date !== false && $date->format($format) === $value;
    }
    private static function publicPolicy(mixed $policy): array
    {
        if (!is_array($policy) || array_is_list($policy) || ($policy['currency'] ?? '') !== 'BRL' || ($policy['billingInterval'] ?? '') !== 'monthly'
            || !is_int($policy['generalAmountCents'] ?? null) || $policy['generalAmountCents'] < 1 || $policy['generalAmountCents'] > 100000000
            || !is_int($policy['personAmountCents'] ?? null) || $policy['personAmountCents'] < 1 || $policy['personAmountCents'] > 100000000
            || !is_int($policy['introductoryMonths'] ?? null) || $policy['introductoryMonths'] < 1 || $policy['introductoryMonths'] > 120
            || !is_bool($policy['clickBillingEnabled'] ?? null)) throw self::unavailable();
        return array_intersect_key($policy, array_flip(['currency','billingInterval','generalAmountCents','personAmountCents','introductoryMonths','clickBillingEnabled']));
    }
    public function request(string $method, string $token, ?array $payload, string $origin): array
    {
        if (!in_array($method, ['GET', 'POST'], true) || !self::validToken($token)) throw new RegistrationError('REGISTRATION_LINK_INVALID', 404, 'Abra o link de cadastro recebido da equipe.');
        if (!in_array($origin, BackendConfig::allowedOrigins(), true)) throw new RegistrationError('ORIGIN_REJECTED', 403, 'Origem não autorizada.');
        if ($method === 'GET' && $payload !== null) throw self::invalid();
        if ($method === 'POST') {
            if (isset($payload['action'])) {
                if (!in_array($payload['action'], ['request_code','verify_code'], true) || array_diff(array_keys($payload), ['action','phone','code']) || !is_string($payload['phone'] ?? null) || strlen($payload['phone']) > 32 || isset($payload['code']) && (!is_string($payload['code']) || !preg_match('/^\d{6}$/D', $payload['code']))) throw self::invalid();
            } else {
            if ($payload === null || array_is_list($payload) || array_diff(array_keys($payload), ['businessName','personType','legalName','document','contactName','email','phone','billingAddress','businessCategory','summary','website','instagram','acceptedPrivacy'])) throw self::invalid();
            foreach ($payload as $key => $value) {
                if ($key === 'billingAddress') {
                    if (!is_array($value) || array_is_list($value) || array_diff(array_keys($value), ['street','number','district','city','state','zipcode','complement'])) throw self::invalid();
                    foreach ($value as $part) if (!is_string($part)) throw self::invalid();
                } elseif ($key === 'acceptedPrivacy') {
                    if (!is_bool($value)) throw self::invalid();
                } elseif (!is_string($value)) throw self::invalid();
            }
            }
        }
        try {
            try { $body = $payload === null ? null : json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR); }
            catch (\JsonException) { throw self::invalid(); }
            if ($body !== null && strlen($body) > self::MAX_BYTES) throw new RegistrationError('BODY_TOO_LARGE', 413, 'Reduza os textos do cadastro.');
            $upstreamOrigin = BackendConfig::bridgeKey() !== '' ? BackendConfig::publicOrigin() : $origin;
            $response = ($this->transport)($method, $this->endpoint, $token, $body, $upstreamOrigin);
            if (!is_array($response) || !is_int($response['status'] ?? null) || !is_string($response['body'] ?? null) || strlen($response['body']) > 65536 || !preg_match('~^application/json(?:\s*;|$)~i', $response['type'] ?? '')) throw self::unavailable();
            $result = json_decode($response['body'], true, 24, JSON_THROW_ON_ERROR);
            if (!is_array($result) || array_is_list($result)) throw self::unavailable();
            if ($response['status'] !== 200) {
                $status = in_array($response['status'], [400,403,404,409,410,413,422,429], true) ? $response['status'] : 503;
                $code = $status < 500 && is_string($result['code'] ?? null) && preg_match('/^[A-Za-z0-9_]{1,80}$/D', $result['code']) ? $result['code'] : 'REGISTRATION_UNAVAILABLE';
                $message = $status < 500 && is_string($result['error'] ?? null) && strlen($result['error']) < 500 ? $result['error'] : self::unavailable()->getMessage();
                throw new RegistrationError($code, $status, $message);
            }
            // A closed public result, never an administrator's submission or a raw provider response.
            if (isset($payload['action'])) {
                $verification = $result['verification'] ?? null;
                if (!is_array($verification) || !in_array($verification['status'] ?? null, ['sent','verified','delivery_unconfirmed','pending'], true) || !is_string($verification['phoneMasked'] ?? null) || strlen($verification['phoneMasked']) > 80 || !self::validInstant($verification['expiresAt'] ?? null) || !self::validInstant($verification['resendAt'] ?? null)) throw self::unavailable();
                return ['verification' => array_intersect_key($verification, array_flip(['status','phoneMasked','expiresAt','resendAt']))];
            }
            $invitation = $result['invitation'] ?? null;
            if (!is_array($invitation) || !is_string($invitation['id'] ?? null) || !preg_match('/^[a-f0-9]{64}$/D', $invitation['id']) || !is_string($invitation['businessName'] ?? null) || !trim($invitation['businessName']) || strlen($invitation['businessName']) > 640 || preg_match('/[\x00-\x1f\x7f]/', $invitation['businessName']) || !in_array($invitation['status'] ?? null, ['invited','expired','submitted','approved','revoked'], true) || !self::validInstant($invitation['expiresAt'] ?? null)) throw self::unavailable();
            $safe = ['invitation' => array_intersect_key($invitation, array_flip(['id','businessName','status','expiresAt']))];
            if ($method === 'POST') {
                if (($result['received'] ?? false) !== true || !in_array($invitation['status'], ['submitted','approved'], true)) throw self::unavailable();
                $safe['received'] = true;
            }
            else {
                if (isset($result['phoneVerificationRequired'])) { if (!is_bool($result['phoneVerificationRequired'])) throw self::unavailable(); $safe['phoneVerificationRequired'] = $result['phoneVerificationRequired']; }
                $safe['commercialPolicy'] = self::publicPolicy($result['commercialPolicy'] ?? null);
                $categories = $result['categories'] ?? null;
                if (!is_array($categories) || !array_is_list($categories) || count($categories) < 1 || count($categories) > 5) throw self::unavailable();
                $seen = [];
                $safe['categories'] = array_map(static function ($entry) use (&$seen): array {
                    if (!is_array($entry) || !in_array($entry['id'] ?? null, ['hospedagem','gastronomia','passeios','compras','servicos'], true) || isset($seen[$entry['id']]) || !is_string($entry['label'] ?? null) || !trim($entry['label']) || strlen($entry['label']) > 320 || preg_match('/[\x00-\x1f\x7f]/', $entry['label'])) throw self::unavailable();
                    $seen[$entry['id']] = true;
                    return ['id' => $entry['id'], 'label' => $entry['label']];
                }, $categories);
            }
            return $safe;
        } catch (RegistrationError $error) { throw $error; }
        catch (Throwable) { throw self::unavailable(); }
    }
    private static function httpRequest(string $method, string $url, string $token, ?string $body, string $origin): array
    {
        if (!BackendConfig::allowedEndpoint($url, '/api/piria/registration') || !in_array($method, ['GET', 'POST'], true)) throw self::unavailable();
        if (!function_exists('curl_init')) throw self::unavailable();
        if (BackendConfig::bridgeKey() !== '') $origin = BackendConfig::publicOrigin();
        $headers = array_merge(['Accept: application/json','Content-Type: application/json','Origin: ' . $origin,'X-Registration-Token: ' . $token], BackendConfig::headers());
        $response = ''; $curl = curl_init($url);
        curl_setopt_array($curl, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_PROTOCOLS => $url === self::LOCAL_ENDPOINT ? CURLPROTO_HTTP : CURLPROTO_HTTPS, CURLOPT_FOLLOWLOCATION => false, CURLOPT_MAXREDIRS => 0, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 20, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$response): int { if (strlen($response) + strlen($chunk) > 65536) return 0; $response .= $chunk; return strlen($chunk); }]);
        if ($body !== null) curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
        try { if (curl_exec($curl) === false) throw self::unavailable(); return ['status' => (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE), 'type' => (string) curl_getinfo($curl, CURLINFO_CONTENT_TYPE), 'body' => $response]; }
        finally { curl_close($curl); }
    }
}
