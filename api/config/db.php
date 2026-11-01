<?php
// Este archivo solo se incluye desde los endpoints; no debe abrirse directamente.
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(403);
    exit;
}

// Todo se sirve desde el mismo origen (./api/...), por eso ya no hace falta CORS abierto.
header("Content-Type: application/json; charset=UTF-8");
header("X-Content-Type-Options: nosniff");
header("Cache-Control: no-store");

// Solo para desarrollo local. En producción usa la variable DATABASE_URL de Vercel.
if (file_exists(__DIR__ . '/env.local.php')) {
    require_once __DIR__ . '/env.local.php';
}

// Zona horaria del usuario (para "hoy" y la fecha de cada serie). Configurable con APP_TZ.
define('APP_TZ', getenv('APP_TZ') ?: 'America/Lima');
date_default_timezone_set(APP_TZ);

$databaseUrl = getenv('DATABASE_URL');

if (!$databaseUrl) {
    http_response_code(500);
    echo json_encode(["error" => "Falta configurar DATABASE_URL"]);
    exit;
}

$dbParts = parse_url($databaseUrl);
$host = $dbParts['host'] ?? '';
$port = $dbParts['port'] ?? 5432;
$user = isset($dbParts['user']) ? urldecode($dbParts['user']) : '';
$pass = isset($dbParts['pass']) ? urldecode($dbParts['pass']) : '';
$dbname = ltrim($dbParts['path'] ?? '', '/');

$dsn = "pgsql:host=$host;port=$port;dbname=$dbname;sslmode=require";

try {
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch (PDOException $e) {
    error_log('Conexión a la base de datos falló: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(["error" => "Error al conectar con la base de datos"]);
    exit;
}
