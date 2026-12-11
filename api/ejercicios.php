<?php
require_once __DIR__ . '/config/auth_guard.php';

function tieneColumnaVideoUrl($pdo) {
    static $existe = null;
    if ($existe !== null) {
        return $existe;
    }
    $stmt = $pdo->prepare("
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'ejercicios'
          AND column_name = 'video_url'
        LIMIT 1
    ");
    $stmt->execute();
    $existe = (bool)$stmt->fetchColumn();
    return $existe;
}

function validarYResolverVideoUrl($urlRaw) {
    $url = trim((string)($urlRaw ?? ''));
    if ($url === '') {
        return null;
    }

    $esquema = strtolower((string)parse_url($url, PHP_URL_SCHEME));
    if (!filter_var($url, FILTER_VALIDATE_URL) || !in_array($esquema, ['http', 'https'], true)) {
        responderJSON(["error" => "El enlace de video debe ser una URL http/https válida"], 400);
    }

    $host = strtolower((string)parse_url($url, PHP_URL_HOST));
    if (preg_match('/(^|\.)(vm|vt)\.tiktok\.com$/i', $host) && function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 8,
                CURLOPT_NOBODY => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 4,
                CURLOPT_CONNECTTIMEOUT => 3,
                CURLOPT_USERAGENT => 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
            ]);
            curl_exec($ch);
            $errno = curl_errno($ch);
            $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $efectiva = trim((string)curl_getinfo($ch, CURLINFO_EFFECTIVE_URL));
            curl_close($ch);

            if ($errno === 0 && $status > 0 && $status < 400 && $efectiva !== '') {
                $esquemaFinal = strtolower((string)parse_url($efectiva, PHP_URL_SCHEME));
                if (filter_var($efectiva, FILTER_VALIDATE_URL) && in_array($esquemaFinal, ['http', 'https'], true)) {
                    return $efectiva;
                }
            }
        }
    }

    return $url;
}

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];
$conVideoUrl = tieneColumnaVideoUrl($pdo);

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
    $campoVideo = $conVideoUrl ? "video_url" : "NULL AS video_url";

    $stmt = $pdo->prepare("
        SELECT id, nombre, grupo_muscular, equipo, {$campoVideo}
        FROM ejercicios
        WHERE usuario_id = ?
        ORDER BY grupo_muscular ASC, nombre ASC
    ");
    $stmt->execute([$targetId]);
    responderJSON($stmt->fetchAll());
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = $input['accion'] ?? '';

    if ($accion === 'crear') {
        $nombre = trim($input['nombre'] ?? '');
        $grupo = trim($input['grupo_muscular'] ?? 'General');
        $equipo = trim($input['equipo'] ?? 'Peso libre');

        if (!$nombre) {
            responderJSON(["error" => "Escribe el nombre del ejercicio"], 400);
        }

        $videoUrl = validarYResolverVideoUrl($input['video_url'] ?? null);

        if ($conVideoUrl) {
            $stmt = $pdo->prepare("
                INSERT INTO ejercicios (usuario_id, nombre, grupo_muscular, equipo, video_url)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id, nombre, grupo_muscular, equipo, video_url
            ");
            $stmt->execute([$usuario['id'], $nombre, $grupo, $equipo, $videoUrl]);
        } else {
            $stmt = $pdo->prepare("
                INSERT INTO ejercicios (usuario_id, nombre, grupo_muscular, equipo)
                VALUES (?, ?, ?, ?)
                RETURNING id, nombre, grupo_muscular, equipo, NULL AS video_url
            ");
            $stmt->execute([$usuario['id'], $nombre, $grupo, $equipo]);
        }
        responderJSON($stmt->fetch(), 201);
    }

    if ($accion === 'editar') {
        $id = (int)($input['id'] ?? 0);
        $nombre = trim($input['nombre'] ?? '');
        $grupo = trim($input['grupo_muscular'] ?? 'General');
        $equipo = trim($input['equipo'] ?? 'Peso libre');

        if (!$id || !$nombre) {
            responderJSON(["error" => "Datos del ejercicio incompletos"], 400);
        }

        $videoUrl = validarYResolverVideoUrl($input['video_url'] ?? null);

        if ($conVideoUrl) {
            $stmt = $pdo->prepare("
                UPDATE ejercicios
                SET nombre = ?, grupo_muscular = ?, equipo = ?, video_url = ?
                WHERE id = ? AND usuario_id = ?
                RETURNING id, nombre, grupo_muscular, equipo, video_url
            ");
            $stmt->execute([$nombre, $grupo, $equipo !== '' ? $equipo : 'Peso libre', $videoUrl, $id, $usuario['id']]);
        } else {
            $stmt = $pdo->prepare("
                UPDATE ejercicios
                SET nombre = ?, grupo_muscular = ?, equipo = ?
                WHERE id = ? AND usuario_id = ?
                RETURNING id, nombre, grupo_muscular, equipo, NULL AS video_url
            ");
            $stmt->execute([$nombre, $grupo, $equipo !== '' ? $equipo : 'Peso libre', $id, $usuario['id']]);
        }

        $actualizado = $stmt->fetch();
        if (!$actualizado) {
            responderJSON(["error" => "Ejercicio no encontrado o sin permiso"], 404);
        }
        responderJSON($actualizado);
    }

    if ($accion === 'eliminar') {
        $id = (int)($input['id'] ?? 0);
        $stmt = $pdo->prepare("DELETE FROM ejercicios WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$id, $usuario['id']]);
        responderJSON(["mensaje" => "Ejercicio eliminado"]);
    }
}

responderJSON(["error" => "Método o acción no válida"], 400);
?>