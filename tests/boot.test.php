<?php

// Essai du decalage des dates de site/boot.php sur une petite base : php tests/boot.test.php

require __DIR__ . '/../site/boot.php';

function check(bool $ok, string $label): void
{
    echo ($ok ? 'ok  ' : 'ECHEC ') . $label . "\n";
    if (!$ok) {
        exit(1);
    }
}

$db = new PDO('sqlite::memory:');
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->exec('CREATE TABLE reservations (id integer, user_id integer, reservation_date date, created_at datetime, start_time time, note varchar, UNIQUE (user_id, reservation_date))');
$db->exec("INSERT INTO reservations VALUES (1, 7, '2026-11-02', '2026-10-30 09:15:00', '12:00:00', '2026-11-02'), (2, 7, '2026-11-09', NULL, '12:00:00', 'x')");

shiftDates($db, 7); // la reservation du 2 avance sur le jour de celle du 9 : l'unicite ne doit pas bloquer
$rows = $db->query('SELECT reservation_date, created_at, start_time, note FROM reservations ORDER BY id')->fetchAll(PDO::FETCH_NUM);

check($rows[0][0] === '2026-11-09' && $rows[1][0] === '2026-11-16', 'les jours avancent d\'une semaine');
check($rows[0][1] === '2026-11-06 09:15:00', 'les dates avec heure avancent aussi');
check($rows[1][1] === null, 'une date vide reste vide');
check($rows[0][2] === '12:00:00' && $rows[0][3] === '2026-11-02', 'les heures et les textes ne bougent pas');
