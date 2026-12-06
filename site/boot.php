<?php

/**
 * Ouverture de la demo dans le navigateur, avant la premiere page : demoBoot($siteUrl).
 *
 * - APP_URL prend l'adresse reelle de la demo (le site en deduit ses liens).
 * - Les dates de la base avancent d'autant de semaines entieres que necessaire depuis la construction : les
 *   reservations restent autour d'aujourd'hui, sur les memes jours de la semaine (week-ends fermes).
 */
function demoBoot(string $siteUrl): void
{
    $env = file_get_contents('/app/.env');
    file_put_contents('/app/.env', preg_replace('/^APP_URL=.*$/m', 'APP_URL=' . $siteUrl, $env));

    $timezone = new DateTimeZone('Europe/Paris');
    $builtOn = new DateTimeImmutable(trim(file_get_contents('/app/storage/app/demo-built-on')), $timezone);
    $days = 7 * intdiv((int) $builtOn->diff(new DateTimeImmutable('today', $timezone))->format('%r%a'), 7);
    if ($days > 0) {
        shiftDates(new PDO('sqlite:/app/database/demo.sqlite'), $days);
    }
}

/**
 * Avance de $days jours chaque colonne date ou date et heure de chaque table. En deux passages (d'abord un siecle plus
 * loin) : SQLite verifie l'unicite ligne par ligne, et une reservation avancee prendrait la place d'une autre.
 */
function shiftDates(PDO $db, int $days): void
{
    $db->beginTransaction();
    $tables = $db->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($tables as $table) {
        foreach ($db->query('PRAGMA table_info("' . $table . '")') as $column) {
            $function = match (strtolower($column['type'])) {
                'date' => 'date',
                'datetime', 'timestamp' => 'datetime',
                default => null,
            };
            if ($function !== null) {
                $name = '"' . $column['name'] . '"';
                foreach (["'+36500 days'", "'-36500 days', '+$days days'"] as $shift) {
                    $db->exec("UPDATE \"$table\" SET $name = $function($name, $shift) WHERE $name IS NOT NULL");
                }
            }
        }
    }
    $db->commit();
}
