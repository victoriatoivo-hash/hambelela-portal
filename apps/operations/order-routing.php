<?php
declare(strict_types=1);

/** The shop reuses its regular rates for free shipping. Amounts are not modes. */
function ops_checkout_mode(array $order): array
{
    $rates = [
        'flat_rate:2'=>'courier', 'flat_rate:3'=>'courier', 'flat_rate:11'=>'courier',
        'flat_rate:4'=>'delivery', 'flat_rate:6'=>'delivery', 'flat_rate:8'=>'delivery',
        'local_pickup:5'=>'collection',
    ];
    $fallback = 'unknown';
    $raw = '';
    $free = false;
    foreach ((array) ($order['shipping_lines'] ?? []) as $line) {
        if (!is_array($line)) continue;
        $method = strtolower(trim((string) ($line['method_id'] ?? '')));
        $title = trim((string) ($line['method_title'] ?? ''));
        if ($title === '') $title = trim((string) ($line['name'] ?? ''));
        $label = trim($method . ' ' . $title);
        if ($label === '') continue;
        $raw = $raw ?: $label;
        $rate = $method;
        if (strpos($rate, ':') === false && !empty($line['instance_id'])) $rate .= ':' . $line['instance_id'];
        if (isset($rates[$rate])) return [$rates[$rate], $label];
        if (preg_match('/^local_pickup(?:[:_]|$)/', $method)) return ['collection', $label];
        foreach ([$title, $method] as $text) {
            if (preg_match('/courier|nam[ _-]?post|pudo|easy[ _-]?parcel|jet[ _-]?x\b/i', $text)) return ['courier', $label];
            if (preg_match('/pick[ _-]?up|collect/i', $text)) return ['collection', $label];
            if (preg_match('/delivery|elisenheim|finkenstein/i', $text)) return ['delivery', $label];
        }
        $free = $free || strpos($method, 'free_shipping') === 0 || (bool) preg_match('/\bfree\b/i', $title)
            || (isset($line['total']) && is_numeric($line['total']) && (float)$line['total'] === 0.0);
        if ($fallback === 'unknown') $fallback = ops_normalize_fulfilment_mode($label);
    }

    // Some POS exports omit free lines but retain the chosen method separately.
    $meta = [];
    foreach ((array) ($order['meta_data'] ?? []) as $entry) {
        if (isset($entry['key'], $entry['value']) && is_string($entry['value'])) $meta[$entry['key']] = $entry['value'];
    }
    foreach (['pos_fulfilment_mode','fulfilment_mode','fulfillment_mode','shipping_method_title','shipping_method'] as $key) {
        foreach ([$order[$key] ?? '', $meta[$key] ?? '', $meta['_'.$key] ?? '', $meta['_hpos_'.$key] ?? ''] as $value) {
            if (!is_string($value) || $value === '') continue;
            if (isset($rates[$value])) return [$rates[$value], $value];
            if (!preg_match('/courier|nam[ _-]?post|pudo|pick[ _-]?up|collect|delivery/i', $value)) continue;
            $mode = ops_normalize_fulfilment_mode($value);
            if ($mode !== 'unknown') return [$mode, $value];
        }
    }

    // Generic free rates and high-value web checkouts with no saved line.
    // Only use a physical shipping destination, never the customer's billing address.
    $shipping = (array) ($order['shipping'] ?? []);
    $missingWebRate = $raw === '' && empty($meta['_hpos_sale'])
        && in_array($order['created_via'] ?? '', ['checkout','store-api'], true)
        && trim((string) ($shipping['address_1'] ?? '')) !== ''
        && (float) ($order['total'] ?? 0) >= 1500 && (float) ($order['shipping_total'] ?? 0) === 0.0;
    if (($free || $missingWebRate) && strtoupper((string) ($shipping['country'] ?? 'NA')) === 'NA') {
        $city = strtolower(trim((string) ($shipping['city'] ?? '')));
        $state = strtoupper(trim((string) ($shipping['state'] ?? '')));
        if (in_array($city, ['windhoek','elisenheim','finkenstein','finkenstein estate'], true)
            || in_array($state, ['KH','KHOMAS'], true)) return ['delivery', $raw];
        if (in_array($state, ['ER','HA','KA','KU','OW','OM','ON','OS','OT','OD','CA','CW','ZA'], true)) return ['courier', $raw];
    }
    return [$raw === '' ? 'collection' : $fallback, $raw];
}
