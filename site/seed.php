<?php

/**
 * Donnees de la demo, ecrites dans la base SQLite d'une copie du site (php site/seed.php <dossier du site>).
 *
 * L'installation passe par l'assistant du site lui-meme (migrations, reglages et menu par defaut), puis chaque
 * extension du catalogue est installee (archive signee, verifiee par l'installateur du site) et activee. On ajoute
 * ensuite les comptes, les ressources, les creneaux et des reservations autour de la date du jour. A chaque ouverture de la
 * demo, site/boot.php avance ces dates d'un nombre entier de semaines : la demo reste a jour sans etre reconstruite.
 * Mot de passe de tous les comptes : DEMO_PASSWORD.
 */

use App\Http\Controllers\InstallController;
use App\Models\Reservation;
use App\Models\Resource;
use App\Models\Role;
use App\Models\Sanction;
use App\Models\User;
use App\Plugins\Catalog;
use App\Plugins\PluginInstaller;
use App\Plugins\PluginManager;
use App\Services\SettingService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

const DEMO_PASSWORD = 'demo1234';
const PAST_DAYS = 21;   // historique visible dans le planning et les statistiques
const FUTURE_DAYS = 13; // reservations a venir

$root = $argv[1] ?? '';
if (!is_file("$root/vendor/autoload.php")) {
    fwrite(STDERR, "Usage : php site/seed.php <dossier du site>\n");
    exit(1);
}

require "$root/vendor/autoload.php";
$app = require "$root/bootstrap/app.php";
$app->make(Kernel::class)->bootstrap();
mt_srand(2026); // memes donnees a chaque construction

$app->make(InstallController::class)->database();
$settings = $app->make(SettingService::class);
foreach (['app_name' => 'NovaCreneaux', 'timezone' => 'Europe/Paris', 'registration_open' => '1', 'max_reservations_per_day' => '2'] as $key => $value) {
    $settings->set($key, $value);
}
installExtensions($app->make(Catalog::class), $app->make(PluginInstaller::class), $app->make(PluginManager::class));
date_default_timezone_set('Europe/Paris');
config(['app.timezone' => 'Europe/Paris']);

$password = Hash::make(DEMO_PASSWORD);
$account = fn (string $name, string $email, Role $role, ?string $classe = null) => User::create([
    'name' => $name, 'email' => $email, 'classe' => $classe, 'password' => $password,
    'is_active' => true, 'is_admin' => $role->is_admin, 'role_id' => $role->id, 'email_verified_at' => now(),
]);

// Memes regles que le formulaire des roles : une valeur refusee par le site (couleur hors #rrggbb) arrete la construction
$staffRole = [
    'label' => 'Personnel', 'color' => '#0dcaf0',
    'permissions' => ['reservations.manage', 'users.manage', 'sanctions.manage', 'pages.manage'],
];
Validator::make($staffRole, Role::rules())->validate();
$staff = Role::create($staffRole + [
    'name' => 'personnel', 'is_admin' => false,
    'description' => 'Gère les réservations et les pages, sans les réglages du site.',
]);
$admin = $account('Camille Bernard', 'admin@exemple.fr', Role::where('name', 'admin')->firstOrFail());
$account('Thomas Petit', 'personnel@exemple.fr', $staff);

$studentRole = Role::defaultUser();
$students = [$account('Léa Dubois', 'eleve@exemple.fr', $studentRole, '2nde 3')];
$names = ['Hugo Martin', 'Chloé Lefebvre', 'Lucas Moreau', 'Emma Garcia', 'Nathan Roux', 'Manon Fournier', 'Enzo Girard',
    'Jade Bonnet', 'Louis Lambert', 'Inès Fontaine', 'Gabriel Rousseau', 'Sarah Vincent', 'Raphaël Muller', 'Zoé Lefèvre',
    'Arthur Faure', 'Camille André', 'Jules Mercier', 'Lina Blanc', 'Adam Guerin', 'Louise Boyer', 'Noah Chevalier',
    'Alice François', 'Tom Robin', 'Clara Gauthier'];
$classes = ['2nde 1', '2nde 2', '2nde 3', '1re G1', '1re G2', 'Tle G1', 'Tle G2'];
foreach ($names as $i => $name) {
    $email = strtolower(iconv('UTF-8', 'ASCII//TRANSLIT', str_replace(' ', '.', $name))) . '@exemple.fr';
    $students[] = $account($name, $email, $studentRole, $classes[$i % count($classes)]);
}

// Ouvert tous les jours : la demo doit pouvoir s'essayer le week-end. Les reservations, elles, suivent la semaine.
$weekend = [6, 7];
$resources = [
    ['CDI', 'Centre de documentation et d\'information : lecture, recherches, travail en autonomie.', [
        ['Récréation du matin', '10:00', '10:20', 25], ['Pause méridienne', '12:00', '13:30', 30], ['Étude', '16:00', '17:30', 20]]],
    ['Salle informatique', 'Vingt postes avec traitement de texte et accès à internet.', [
        ['Midi', '12:30', '13:30', 20], ['Fin de journée', '17:00', '18:00', 12]]],
    ['Salle de travail en groupe', 'Petite salle avec tableau blanc, pour les exposés et les projets.', [
        ['Midi', '12:15', '13:15', 6]]],
];
$slots = [];
foreach ($resources as [$name, $description, $slotList]) {
    $resource = Resource::create(['name' => $name, 'description' => $description, 'is_active' => true,
        'open_time' => '07:30', 'close_time' => '18:00', 'closed_days' => []]);
    foreach ($slotList as [$slotName, $start, $end, $capacity]) {
        $slots[] = $resource->slots()->create(['name' => $slotName, 'start_time' => $start, 'end_time' => $end,
            'max_capacity' => $capacity, 'is_active' => true]);
    }
}

// Reservations : chaque jour ouvre, une part des places de chaque creneau, jamais deux fois le meme eleve le meme jour
$today = Carbon::today();
for ($offset = -PAST_DAYS; $offset <= FUTURE_DAYS; $offset++) {
    $day = $today->copy()->addDays($offset);
    if (in_array($day->isoWeekday(), $weekend, true)) {
        continue;
    }
    $free = $students;
    shuffle($free);
    foreach ($slots as $slot) {
        $count = intdiv($slot->max_capacity * mt_rand(15, 60), 100);
        foreach (array_splice($free, 0, min($count, count($free))) as $student) {
            $reservation = Reservation::create(['user_id' => $student->id, 'slot_id' => $slot->id, 'reservation_date' => $day->toDateString()]);
            $bookedAt = $day->copy()->subDays(mt_rand(1, 5))->setTime(mt_rand(8, 18), mt_rand(0, 59));
            $reservation->created_at = $bookedAt->min(now()->subMinutes(mt_rand(5, 600))); // jamais dans le futur
            $reservation->save();
        }
    }
}

Sanction::create(['user_id' => $students[5]->id, 'admin_id' => $admin->id, 'type' => 'warning', 'severity' => 'minor',
    'reason' => 'Réservation non honorée sans prévenir.']);

echo 'Demo : ' . User::count() . ' comptes, ' . count($slots) . ' creneaux, ' . Reservation::count() . " reservations.\n";

/**
 * Installe et active chaque extension du catalogue. Une extension qui echoue (par exemple, elle demande une version du
 * site pas encore publiee) est signalee et laissee de cote : la demo part sans elle.
 */
function installExtensions(Catalog $catalog, PluginInstaller $installer, PluginManager $plugins): void
{
    $index = $catalog->get(true);
    if ($index['error'] !== null) {
        fwrite(STDERR, "Catalogue des extensions illisible : {$index['error']}\n");
        exit(1);
    }
    foreach ($index['plugins'] as $id => $entry) {
        try {
            $installer->install($entry);
            $plugins->enable($id);
            echo "Extension {$id} {$entry['version']} installee.\n";
        } catch (Throwable $e) {
            fwrite(STDERR, "Extension {$id} laissee de cote : {$e->getMessage()}\n");
        }
    }
}
