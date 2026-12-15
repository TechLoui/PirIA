<?php
declare(strict_types=1);

namespace PiriTour;
require_once __DIR__ . '/ExperienceGateway.php';

use Closure;
use RuntimeException;

require_once __DIR__ . '/BackendConfig.php';

final class CatalogueError extends RuntimeException
{
    public function __construct(public readonly string $publicCode, public readonly int $httpStatus, string $message)
    {
        parent::__construct($message);
    }
}

/** Public catalogue only. This gateway has no credentials or administrative routes. */
final class CatalogueGateway
{
    public const ENDPOINT = BackendConfig::DEFAULT_BASE_URL . '/api/piria/catalogue';
    public const TTL = 60;
    public const MAX_STALE = 3600;
    private const FAILURE_COOLDOWN = 15;
    private const MAX_RECORDS = 5000;
    private const MAX_PAGE_BYTES = 1048576;
    private const MAX_CACHE_BYTES = 16777216;
    private const FETCH_SECONDS = 12;
    private const CATEGORIES = [
        'hospedagem' => 'Pousadas e hotéis', 'gastronomia' => 'Restaurantes e cafés',
        'passeios' => 'Passeios e natureza', 'compras' => 'Compras e artesanato', 'servicos' => 'Serviços',
    ];
    private readonly Closure $transport;
    private readonly Closure $clock;
    private readonly string $cacheDirectory;
    private readonly string $audience;

    public function __construct(?string $cacheDirectory = null, ?callable $transport = null, ?callable $clock = null, string $audience = 'partners')
    {
        if (!in_array($audience, ['partners', 'all'], true)) throw self::unavailable();
        $this->audience = $audience;
        $directory = $cacheDirectory ?? (getenv('PIRITOUR_CACHE_DIR') ?: rtrim(sys_get_temp_dir(), '/\\') . '/piritour-catalogue-' . substr(hash('sha256', __DIR__), 0, 12));
        if (!preg_match('~^(?:[A-Za-z]:[\\\\/]|/)~', $directory)) {
            throw self::unavailable();
        }
        $this->cacheDirectory = rtrim($directory, '/\\') . ($audience === 'all' ? '/directory' : '');
        $this->transport = Closure::fromCallable($transport ?? [self::class, 'httpGet']);
        $this->clock = Closure::fromCallable($clock ?? static fn (): int => time());
    }

    /** @return array{q:string,category:string,audience:string,type:string,page:int,pageSize:int} */
    public static function validateQuery(array $raw, string $audience = 'partners'): array
    {
        if (array_diff(array_keys($raw), ['q', 'category', 'audience', 'page', 'pageSize', ...($audience === 'all' ? ['type'] : [])])) {
            throw self::invalidQuery();
        }
        $q = $raw['q'] ?? '';
        $category = $raw['category'] ?? '';
        if (!is_string($q) || strlen($q) > 640 || preg_match('//u', $q) !== 1 || preg_match('/[\x00-\x1f\x7f]/', $q)
            || preg_match_all('/./us', $q) > 160 || !is_string($category) || ($category !== '' && !array_key_exists($category, self::CATEGORIES))) {
            throw self::invalidQuery();
        }
        $integer = static function (mixed $value, int $fallback, int $maximum): int {
            if ($value === null) return $fallback;
            if ((!is_string($value) && !is_int($value)) || !preg_match('/^[1-9][0-9]{0,5}$/D', (string) $value) || (int) $value > $maximum) throw self::invalidQuery();
            return (int) $value;
        };
        $requested = $raw['audience'] ?? $audience;
        if (!is_string($requested) || !in_array($requested, ['all', 'partners'], true)) throw self::invalidQuery();
        $type = $raw['type'] ?? '';
        if (!is_string($type) || ($type !== '' && !isset(self::LODGING_TYPES[$type])) || ($type !== '' && $category !== 'hospedagem')) throw self::invalidQuery();
        // Audience is selected by the PHP route, never by a visitor parameter.
        return ['q' => trim($q), 'category' => $category, 'audience' => $audience, 'type' => $type, 'page' => $integer($raw['page'] ?? null, 1, 100000), 'pageSize' => $integer($raw['pageSize'] ?? null, 12, 100)];
    }

    public const LODGING_TYPES = ['pousadas' => 'Pousadas', 'casas-temporada' => 'Casas de temporada', 'hoteis' => 'Hotéis', 'chales-cabanas' => 'Chalés e cabanas', 'flats-lofts' => 'Flats e lofts', 'hostels-camping' => 'Hostels e camping', 'outros' => 'Outras hospedagens'];

    /** Name and explicit tags only; a house mentioned in a pousada description is not a rental. */
    public static function lodgingType(array $business): string
    {
        if (($business['category'] ?? '') !== 'hospedagem') return '';
        $name = self::fold($business['name']);
        $tags = array_map([self::class, 'fold'], $business['tags'] ?? []);
        foreach (['pousadas', 'casas-temporada', 'hoteis', 'chales-cabanas', 'flats-lofts', 'hostels-camping'] as $type) {
            if (in_array('tipo:' . $type, $tags, true)) return $type;
        }
        if (preg_match('/\bpousada\b/', $name)) return 'pousadas';
        if (preg_match('/\b(?:hotel|hoteis|resort)\b/', $name)) return 'hoteis';
        if (preg_match('/\b(?:hostel|albergue|camping|campings|acampamento)\b/', $name)) return 'hostels-camping';
        if (preg_match('/\b(?:chales?|cabanas?|bangalos?)\b/', $name)) return 'chales-cabanas';
        if (preg_match('/\b(?:flats?|lofts?|apartamentos?|studios?)\b/', $name)) return 'flats-lofts';
        if (preg_match('/\b(?:casas?|chacaras?|sitios?|temporada|houses?)\b/', $name) || in_array('casa de temporada', $tags, true)) return 'casas-temporada';
        return 'outros';
    }

    /** @return array{payload:array,age:int,stale:bool} */
    public function query(array $raw): array
    {
        $query = self::validateQuery($raw, $this->audience);
        $snapshot = $this->snapshot();
        $now = ($this->clock)();
        $visible = array_values(array_filter($snapshot['businesses'], static fn (array $business): bool => is_string($business['commercialVisibleUntil'] ?? null) && strtotime($business['commercialVisibleUntil']) > $now));
        $all = $this->audience === 'all' ? $visible : array_values(array_filter($visible, static fn (array $business): bool => ($business['isPartner'] ?? false) === true));
        $terms = self::searchTerms($query['q']);
        $matching = array_values(array_filter($all, static function (array $business) use ($query, $terms): bool {
            if ($query['category'] !== '' && $business['category'] !== $query['category']) return false;
            if ($query['type'] !== '' && self::lodgingType($business) !== $query['type']) return false;
            $text = self::fold(implode(' ', [$business['name'], $business['summary'], $business['address'], ...$business['tags']]));
            $words = null;
            foreach ($terms as $term) {
                if (str_contains($text, $term)) continue;
                // A small lexical relationship, not an inferred menu or category.
                $pizzaWords = ['pizza', 'pizzas', 'pizzaria', 'pizzarias'];
                if (!in_array($term, $pizzaWords, true)) return false;
                $words ??= array_fill_keys(self::searchWords($text), true);
                if (!array_intersect_key($words, array_fill_keys($pizzaWords, true))) return false;
            }
            return true;
        }));
        // Preserve source order within each group while showing featured partners first.
        $matching = $this->audience === 'all' ? $matching : array_merge(
            array_values(array_filter($matching, static fn (array $business): bool => ($business['isFeatured'] ?? false) === true)),
            array_values(array_filter($matching, static fn (array $business): bool => ($business['isFeatured'] ?? false) !== true))
        );
        $total = count($matching);
        $categories = [];
        foreach (self::CATEGORIES as $id => $label) {
            $categories[] = ['id' => $id, 'label' => $label, 'count' => count(array_filter($all, static fn (array $business): bool => $business['category'] === $id))];
        }
        $age = max(0, ($this->clock)() - $snapshot['fetchedAt']);
        return ['payload' => ['businesses' => array_slice($matching, ($query['page'] - 1) * $query['pageSize'], $query['pageSize']),
            'total' => $total, 'page' => $query['page'], 'pageSize' => $query['pageSize'], 'pages' => (int) ceil($total / $query['pageSize']), 'categories' => $categories,
            ...($this->audience === 'all' ? ['updatedAt' => gmdate('Y-m-d', $snapshot['fetchedAt']), 'lodgingTypes' => array_map(static fn (string $id, string $label): array => ['id' => $id, 'label' => $label, 'count' => count(array_filter($all, static fn (array $b): bool => self::lodgingType($b) === $id))], array_keys(self::LODGING_TYPES), array_values(self::LODGING_TYPES))] : [])],
            'age' => $age, 'stale' => $age >= self::TTL];
    }

    private function snapshot(): array
    {
        $this->ensureDirectory();
        $cached = $this->readCache();
        if ($cached !== null && ($this->clock)() - $cached['fetchedAt'] < self::TTL) return $cached;
        $lock = @fopen($this->cacheDirectory . '/snapshot.lock', 'c');
        if ($lock === false) throw self::unavailable();
        $locked = flock($lock, LOCK_EX | LOCK_NB);
        if (!$locked && $cached !== null) { fclose($lock); return $cached; }
        $deadline = microtime(true) + 1;
        while (!$locked && microtime(true) < $deadline) {
            usleep(50000);
            $fresh = $this->readCache();
            if ($fresh !== null && ($this->clock)() - $fresh['fetchedAt'] < self::TTL) { fclose($lock); return $fresh; }
            $locked = flock($lock, LOCK_EX | LOCK_NB);
        }
        if (!$locked) { fclose($lock); throw self::unavailable(); }
        try {
            $cached = $this->readCache();
            if ($cached !== null && ($this->clock)() - $cached['fetchedAt'] < self::TTL) return $cached;
            $attemptPath = $this->cacheDirectory . '/last-attempt';
            $lastAttempt = @file_get_contents($attemptPath);
            if (is_string($lastAttempt) && ctype_digit($lastAttempt) && ($this->clock)() - (int) $lastAttempt < self::FAILURE_COOLDOWN) {
                if ($cached !== null) return $cached;
                if (($bundled = $this->bundledSnapshot()) !== null) return $bundled;
                throw self::unavailable();
            }
            if (@file_put_contents($attemptPath, (string) ($this->clock)(), LOCK_EX) === false) throw self::unavailable();
            @chmod($attemptPath, 0600);
            try {
                $snapshot = $this->fetchSnapshot();
                $encoded = json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                if (strlen($encoded) > self::MAX_CACHE_BYTES) throw self::unavailable();
                $temporary = tempnam($this->cacheDirectory, '.snapshot-');
                if ($temporary === false) throw self::unavailable();
                try {
                    @chmod($temporary, 0600);
                    if (file_put_contents($temporary, $encoded, LOCK_EX) !== strlen($encoded) || !@rename($temporary, $this->cacheDirectory . '/snapshot.json')) throw self::unavailable();
                } finally { if (is_file($temporary)) @unlink($temporary); }
                return $snapshot;
            } catch (\Throwable) {
                if ($cached !== null) return $cached;
                if (($bundled = $this->bundledSnapshot()) !== null) return $bundled;
                throw self::unavailable();
            }
        } finally { flock($lock, LOCK_UN); fclose($lock); }
    }

    /** Public allowlisted snapshot shipped with the site; no credentials or draft records. */
    private function bundledSnapshot(): ?array
    {
        // An editorial export cannot establish a live trial or paid period.
        // Never restore the former free directory after a network failure.
        return null;
    }

    private function ensureDirectory(): void
    {
        if (!is_dir($this->cacheDirectory) && !@mkdir($this->cacheDirectory, 0700, true) && !is_dir($this->cacheDirectory)) throw self::unavailable();
        $directory = realpath($this->cacheDirectory);
        $public = realpath(dirname(__DIR__) . '/public');
        $root = isset($_SERVER['DOCUMENT_ROOT']) && is_string($_SERVER['DOCUMENT_ROOT']) ? realpath($_SERVER['DOCUMENT_ROOT']) : false;
        foreach (array_filter([$public, $root]) as $webRoot) {
            $prefix = strtolower(str_replace('\\', '/', $webRoot));
            $resolved = strtolower(str_replace('\\', '/', $directory ?: ''));
            if ($resolved === $prefix || str_starts_with($resolved, $prefix . '/')) throw self::unavailable();
        }
        if ($directory === false || !is_writable($directory)) throw self::unavailable();
    }

    private function readCache(): ?array
    {
        $path = $this->cacheDirectory . '/snapshot.json';
        if (!is_file($path) || filesize($path) > self::MAX_CACHE_BYTES) return null;
        try {
            $json = @file_get_contents($path);
            if ($json === false) return null;
            $snapshot = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
            $now = ($this->clock)();
            if (!is_array($snapshot) || ($snapshot['version'] ?? null) !== 1 || !is_int($snapshot['fetchedAt'] ?? null)
                || $snapshot['fetchedAt'] > $now + 5 || $now - $snapshot['fetchedAt'] > self::MAX_STALE
                || !is_array($snapshot['businesses'] ?? null) || !array_is_list($snapshot['businesses']) || count($snapshot['businesses']) > self::MAX_RECORDS) return null;
            $snapshot['businesses'] = array_map([self::class, 'sanitizeBusiness'], $snapshot['businesses']);
            return $snapshot;
        } catch (\Throwable) { return null; }
    }

    private function fetchSnapshot(): array
    {
        $businesses = []; $seen = []; $total = null;
        $deadline = microtime(true) + self::FETCH_SECONDS;
        for ($page = 1; $page <= (int) ceil(self::MAX_RECORDS / 100); $page++) {
            $remaining = $deadline - microtime(true);
            if ($remaining <= 0) throw self::unavailable();
            $url = BackendConfig::endpoint($this->audience === 'all' ? '/api/piria/directory' : '/api/piria/catalogue') . '?' . http_build_query(['page' => $page, 'pageSize' => 100], '', '&', PHP_QUERY_RFC3986);
            $response = ($this->transport)($url, $remaining);
            if (!is_array($response) || ($response['status'] ?? null) !== 200 || !is_string($response['body'] ?? null)
                || strlen($response['body']) > self::MAX_PAGE_BYTES || !preg_match('~^application/json(?:\s*;|$)~i', $response['type'] ?? '')) throw self::unavailable();
            $data = json_decode($response['body'], true, 32, JSON_THROW_ON_ERROR);
            if (!is_array($data) || !is_int($data['total'] ?? null) || $data['total'] < 0 || $data['total'] > self::MAX_RECORDS
                || ($data['page'] ?? null) !== $page || ($data['pageSize'] ?? null) !== 100
                || !is_array($data['businesses'] ?? null) || !array_is_list($data['businesses']) || count($data['businesses']) > 100) throw self::unavailable();
            $total ??= $data['total'];
            if ($data['total'] !== $total || ($data['pages'] ?? null) !== (int) ceil($total / 100)) throw self::unavailable();
            foreach ($data['businesses'] as $raw) {
                $business = self::sanitizeBusiness($raw);
                if (isset($seen[$business['id']])) throw self::unavailable();
                $seen[$business['id']] = true; $businesses[] = $business;
            }
            if ($page >= max(1, (int) ceil($total / 100))) {
                if (count($businesses) !== $total) throw self::unavailable();
                return ['version' => 1, 'fetchedAt' => ($this->clock)(), 'businesses' => $businesses];
            }
        }
        throw self::unavailable();
    }

    public static function sanitizeBusiness(mixed $raw): array
    {
        if (!is_array($raw) || !preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $raw['id'] ?? '') || !array_key_exists($raw['category'] ?? '', self::CATEGORIES)
            || (isset($raw['publicationStatus']) && $raw['publicationStatus'] !== 'published')) throw self::unavailable();
        $text = static function (mixed $value, int $max): string {
            if (!is_string($value) || strlen($value) > $max * 4 || preg_match('//u', $value) !== 1 || preg_match_all('/./us', $value) > $max || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f]/', $value)) throw self::unavailable();
            return trim($value);
        };
        $result = ['id' => $raw['id'], 'name' => $text($raw['name'] ?? '', 160), 'category' => $raw['category'], 'summary' => $text($raw['summary'] ?? '', 2400), 'address' => $text($raw['address'] ?? '', 400), 'city' => 'Pirenópolis', 'state' => 'GO'];
        if(isset($raw['visitorInfo']))$result['visitorInfo']=$text($raw['visitorInfo'],6000);
        if (strlen($result['name']) < 2 || (isset($raw['city']) && $raw['city'] !== 'Pirenópolis') || (isset($raw['state']) && $raw['state'] !== 'GO')) throw self::unavailable();
        foreach (['website', 'instagram', 'mapsUrl'] as $field) $result[$field] = self::safeUrl($raw[$field] ?? '');
        $result['phone'] = $text($raw['phone'] ?? '', 60);
        $whatsapp = $text($raw['whatsapp'] ?? '', 180);
        $result['whatsapp'] = preg_match('~^(?:\+?[0-9 ()-]{7,30}|https://wa\.me/[0-9]{7,15}/?)$~D', $whatsapp) ? $whatsapp : '';
        $location = $raw['location'] ?? null;
        $result['location'] = is_array($location) && is_numeric($location['latitude'] ?? null) && is_numeric($location['longitude'] ?? null)
            && (float) $location['latitude'] >= -17 && (float) $location['latitude'] <= -14 && (float) $location['longitude'] >= -50 && (float) $location['longitude'] <= -47
            ? ['latitude' => (float) $location['latitude'], 'longitude' => (float) $location['longitude']] : null;
        $result['googlePlaceId'] = is_string($raw['googlePlaceId'] ?? '') && preg_match('/^[A-Za-z0-9_-]{0,255}$/D', $raw['googlePlaceId'] ?? '') ? ($raw['googlePlaceId'] ?? '') : '';
        $result['verifiedAt'] = self::safeDate($raw['verifiedAt'] ?? '');
        if (array_key_exists('verificationStatus', $raw) && !in_array($raw['verificationStatus'], ['documented', 'unverified'], true)) throw self::unavailable();
        $result['verificationStatus'] = $raw['verificationStatus'] ?? ($result['verifiedAt'] !== '' ? 'documented' : 'unverified');
        $result['partner'] = ($raw['partner'] ?? false) === true;
        $result['isPartner'] = ($raw['isPartner'] ?? false) === true;
        $result['isFeatured'] = $result['isPartner'] && ($raw['isFeatured'] ?? false) === true;
        $expiry = $raw['commercialVisibleUntil'] ?? '';
        $result['commercialVisibleUntil'] = is_string($expiry) && preg_match('/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/D', $expiry) && strtotime($expiry) !== false ? $expiry : '';
        $logo = $result['isPartner'] ? self::safeLogo($raw['logo'] ?? null, $result['id']) : null;
        if ($logo !== null) $result['logo'] = $logo;
        $experience=ExperienceGateway::descriptor($raw);
        if($experience!==null) $result['experienceBooking']=$experience;
        $result['bookingBenefit'] = $result['partner'] && ($raw['bookingBenefit'] ?? false) === true;
        $result['bookingStatus'] = $result['bookingBenefit'] ? 'integration_pending' : 'not_enabled';
        $result['tags'] = [];
        foreach (array_slice(is_array($raw['tags'] ?? null) ? $raw['tags'] : [], 0, 16) as $tag) $result['tags'][] = $text($tag, 60);
        $result['sources'] = [];
        foreach (array_slice(is_array($raw['sources'] ?? null) ? $raw['sources'] : [], 0, 12) as $source) {
            if (!is_array($source)) continue;
            $url = self::safeUrl($source['url'] ?? ''); $date = self::safeDate($source['checkedAt'] ?? '');
            if ($url !== '' && $date !== '') $result['sources'][] = ['url' => $url, 'title' => $text($source['title'] ?? '', 200), 'checkedAt' => $date];
        }
        $result['photos'] = [];
        foreach (array_slice(is_array($raw['photos'] ?? null) ? $raw['photos'] : [], 0, 12) as $photo) {
            if (!is_array($photo) || ($photo['reviewStatus'] ?? '') !== 'approved' || ($photo['displayAllowed'] ?? false) !== true || ($photo['provider'] ?? '') !== 'official_website') continue;
            $url = self::safeUrl($photo['url'] ?? ''); $source = self::safeUrl($photo['sourceUrl'] ?? '');
            if ($url !== '' && $source !== '') $result['photos'][] = ['url' => $url, 'caption' => $text($photo['caption'] ?? '', 240), 'sourceUrl' => $source, 'attribution' => $text($photo['attribution'] ?? '', 500), 'reviewStatus' => 'approved', 'displayAllowed' => true, 'provider' => 'official_website'];
        }
        return $result;
    }

    public static function safeLogo(mixed $raw, ?string $businessId = null): ?array
    {
        if (!is_array($raw) || !is_string($raw['id'] ?? null) || !preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/D', $raw['id'])
            || !is_string($raw['url'] ?? null) || !preg_match('~^https://piritur\.com\.br/painel/api/piria/branding/[A-Za-z0-9_-]{1,128}/' . $raw['id'] . '$~D', $raw['url'])
            || !is_int($raw['width'] ?? null) || !is_int($raw['height'] ?? null) || $raw['width'] < 1 || $raw['height'] < 1 || $raw['width'] > 1600 || $raw['height'] > 1600
            || !is_string($raw['attribution'] ?? null) || strlen($raw['attribution']) > 2000 || preg_match('//u', $raw['attribution']) !== 1 || preg_match_all('/./us', $raw['attribution']) > 500 || strlen(trim($raw['attribution'])) < 2 || preg_match('/[\x00-\x1f\x7f]/', $raw['attribution'])
            || !in_array($raw['displayTone'] ?? 'light', ['light', 'dark'], true)) return null;
        if (str_starts_with($businessId ?? '', 'tenant-') && !str_contains($raw['url'], '/branding/' . substr($businessId, 7) . '/')) return null;
        return ['id' => $raw['id'], 'url' => $raw['url'], 'width' => $raw['width'], 'height' => $raw['height'], 'attribution' => trim($raw['attribution']), 'displayTone' => $raw['displayTone'] ?? 'light'];
    }

    private static function safeUrl(mixed $value): string
    {
        if (!is_string($value) || strlen($value) > 2048 || !filter_var($value, FILTER_VALIDATE_URL)) return '';
        $parts = parse_url($value);
        $host = strtolower($parts['host'] ?? '');
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) || !str_contains($host, '.')
            || filter_var(trim($host, '[]'), FILTER_VALIDATE_IP) || preg_match('/\.(?:localhost|local|internal)$/D', $host)) return '';
        return $value;
    }

    private static function safeDate(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts) || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) return '';
        return $value;
    }

    /** @return list<string> */
    private static function searchWords(string $value): array
    {
        preg_match_all('/[\p{L}\p{N}]+/u', self::fold($value), $matches);
        return array_values(array_unique($matches[0]));
    }

    /** Keep meaningful terms conjunctive, including negations and restrictions.
     * Generic words alone retain their literal search instead of selecting all. */
    private static function searchTerms(string $query): array
    {
        $words = self::searchWords($query);
        if (!$words) return trim($query) === '' ? [] : [self::fold(trim($query))];
        $fillers = ['a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'para', 'pra', 'por', 'com', 'e', 'quero', 'queria', 'gostaria', 'procuro', 'procurando', 'busco', 'buscar', 'encontrar', 'onde', 'tem', 'ha', 'existe', 'algum', 'alguma', 'comer', 'estou', 'preciso', 'piri', 'pirenopolis'];
        $meaningful = array_values(array_filter($words, static fn (string $word): bool => !in_array($word, $fillers, true)));
        return $meaningful ?: $words;
    }

    private static function fold(string $value): string
    {
        $value = strtr($value, ['Á'=>'a','À'=>'a','Â'=>'a','Ã'=>'a','Ä'=>'a','á'=>'a','à'=>'a','â'=>'a','ã'=>'a','ä'=>'a','É'=>'e','Ê'=>'e','È'=>'e','é'=>'e','ê'=>'e','è'=>'e','Í'=>'i','í'=>'i','Ó'=>'o','Ô'=>'o','Õ'=>'o','Ö'=>'o','ó'=>'o','ô'=>'o','õ'=>'o','ö'=>'o','Ú'=>'u','Ü'=>'u','ú'=>'u','ü'=>'u','Ç'=>'c','ç'=>'c']);
        return function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    }

    /** Fixed destination: production HTTPS or the allowlisted local preview, without redirects. */
    public static function httpGet(string $url, float $remaining): array
    {
        $parts = explode('?', $url, 2);
        if (count($parts) !== 2 || !(BackendConfig::allowedEndpoint($parts[0], '/api/piria/catalogue') || BackendConfig::allowedEndpoint($parts[0], '/api/piria/directory')) || !preg_match('/^page=[1-9][0-9]{0,3}&pageSize=100$/D', $parts[1]) || $remaining <= 0) throw self::unavailable();
        $headers = array_merge(['Accept: application/json'], BackendConfig::headers());
        $timeout = max(0.1, min(8, $remaining));
        if (function_exists('curl_init')) {
            $body = ''; $overflow = false;
            $handle = curl_init($url);
            curl_setopt_array($handle, [CURLOPT_HTTPGET => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_MAXREDIRS => 0, CURLOPT_PROTOCOLS => str_starts_with($url, 'http://127.0.0.1:8093/') ? CURLPROTO_HTTP : CURLPROTO_HTTPS,
                CURLOPT_CONNECTTIMEOUT_MS => (int) (min(3, $timeout) * 1000), CURLOPT_TIMEOUT_MS => (int) ($timeout * 1000),
                CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_HTTPHEADER => $headers, CURLOPT_USERAGENT => 'PiriTour-Catalogue/1.0',
                CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$body, &$overflow): int {
                    if (strlen($body) + strlen($chunk) > self::MAX_PAGE_BYTES) { $overflow = true; return 0; }
                    $body .= $chunk; return strlen($chunk);
                }]);
            try {
                if (curl_exec($handle) === false || $overflow) throw self::unavailable();
                return ['status' => (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE), 'type' => (string) curl_getinfo($handle, CURLINFO_CONTENT_TYPE), 'body' => $body];
            } finally { curl_close($handle); }
        }
        if (str_starts_with($url, 'https://') && !extension_loaded('openssl')) throw self::unavailable();
        $context = stream_context_create(['http' => ['method' => 'GET', 'header' => implode("\r\n", array_merge($headers, ['User-Agent: PiriTour-Catalogue/1.0'])) . "\r\n", 'follow_location' => 0, 'max_redirects' => 0, 'ignore_errors' => true, 'timeout' => $timeout],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'allow_self_signed' => false]]);
        $started = microtime(true); $stream = @fopen($url, 'rb', false, $context);
        if ($stream === false) throw self::unavailable();
        try {
            $body = ''; $status = 0; $type = '';
            foreach ((stream_get_meta_data($stream)['wrapper_data'] ?? []) as $header) {
                if (preg_match('~^HTTP/\S+\s+(\d{3})~', $header, $parts)) $status = (int) $parts[1];
                if (stripos($header, 'Content-Type:') === 0) $type = trim(substr($header, 13));
            }
            if ($status !== 200) return ['status' => $status, 'type' => $type, 'body' => ''];
            while (!feof($stream)) {
                $left = $timeout - (microtime(true) - $started);
                if ($left <= 0) throw self::unavailable();
                stream_set_timeout($stream, (int) $left, (int) (($left - (int) $left) * 1000000));
                $chunk = fread($stream, 16384);
                if ($chunk === false || stream_get_meta_data($stream)['timed_out'] || strlen($body) + strlen($chunk) > self::MAX_PAGE_BYTES) throw self::unavailable();
                $body .= $chunk;
            }
            return ['status' => $status, 'type' => $type, 'body' => $body];
        } finally { fclose($stream); }
    }

    private static function invalidQuery(): CatalogueError { return new CatalogueError('INVALID_SEARCH', 422, 'Confira os filtros e o texto da busca.'); }
    private static function unavailable(): CatalogueError { return new CatalogueError('CATALOGUE_TEMPORARILY_UNAVAILABLE', 503, 'Não foi possível consultar o catálogo agora. Tente novamente em instantes.'); }
}
