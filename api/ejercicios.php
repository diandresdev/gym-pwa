<?php
require_once __DIR__ . '/config/auth_guard.php';

function obtenerColumnasEjercicios($pdo) {
    static $cols = null;
    if ($cols !== null) {
        return $cols;
    }
    $stmt = $pdo->prepare("
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'ejercicios'
    ");
    $stmt->execute();
    $lista = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
    $cols = array_flip($lista);
    return $cols;
}

function normalizarNotaTecnica($raw) {
    $nota = trim((string)($raw ?? ''));
    if ($nota === '') {
        return null;
    }
    $len = function_exists('mb_strlen') ? mb_strlen($nota, 'UTF-8') : strlen($nota);
    if ($len > 500) {
        responderJSON(["error" => "La nota técnica no puede superar 500 caracteres"], 400);
    }
    return $nota;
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
$colsEj = obtenerColumnasEjercicios($pdo);
$conVideoUrl = isset($colsEj['video_url']);
$conNotaTecnica = isset($colsEj['nota_tecnica']);

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
    $campoVideo = $conVideoUrl ? "video_url" : "NULL AS video_url";
    $campoNota = $conNotaTecnica ? "nota_tecnica" : "NULL AS nota_tecnica";

    $stmt = $pdo->prepare("
        SELECT id, nombre, grupo_muscular, equipo, {$campoVideo}, {$campoNota}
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
        $notaTecnica = normalizarNotaTecnica($input['nota_tecnica'] ?? null);

        $colsIns = ['usuario_id', 'nombre', 'grupo_muscular', 'equipo'];
        $valsIns = [$usuario['id'], $nombre, $grupo, $equipo];
        $ret = ['id', 'nombre', 'grupo_muscular', 'equipo'];

        if ($conVideoUrl) {
            $colsIns[] = 'video_url';
            $valsIns[] = $videoUrl;
            $ret[] = 'video_url';
        } else {
            $ret[] = 'NULL AS video_url';
        }

        if ($conNotaTecnica) {
            $colsIns[] = 'nota_tecnica';
            $valsIns[] = $notaTecnica;
            $ret[] = 'nota_tecnica';
        } else {
            $ret[] = 'NULL AS nota_tecnica';
        }

        $placeholders = implode(', ', array_fill(0, count($colsIns), '?'));
        $stmt = $pdo->prepare(
            "INSERT INTO ejercicios (" . implode(', ', $colsIns) . ") VALUES ({$placeholders}) RETURNING " . implode(', ', $ret)
        );
        $stmt->execute($valsIns);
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
        $notaTecnica = normalizarNotaTecnica($input['nota_tecnica'] ?? null);

        $sets = ['nombre = ?', 'grupo_muscular = ?', 'equipo = ?'];
        $params = [$nombre, $grupo, $equipo !== '' ? $equipo : 'Peso libre'];
        $ret = ['id', 'nombre', 'grupo_muscular', 'equipo'];

        if ($conVideoUrl) {
            $sets[] = 'video_url = ?';
            $params[] = $videoUrl;
            $ret[] = 'video_url';
        } else {
            $ret[] = 'NULL AS video_url';
        }

        if ($conNotaTecnica) {
            $sets[] = 'nota_tecnica = ?';
            $params[] = $notaTecnica;
            $ret[] = 'nota_tecnica';
        } else {
            $ret[] = 'NULL AS nota_tecnica';
        }

        $params[] = $id;
        $params[] = $usuario['id'];
        $stmt = $pdo->prepare(
            "UPDATE ejercicios SET " . implode(', ', $sets) . " WHERE id = ? AND usuario_id = ? RETURNING " . implode(', ', $ret)
        );
        $stmt->execute($params);

        $actualizado = $stmt->fetch();
        if (!$actualizado) {
            responderJSON(["error" => "Ejercicio no encontrado o sin permiso"], 404);
        }
        responderJSON($actualizado);
    }

    if ($accion === 'guardar_nota') {
        $id = (int)($input['id'] ?? 0);
        if (!$id) {
            responderJSON(["error" => "ID de ejercicio requerido"], 400);
        }

        $notaTecnica = normalizarNotaTecnica($input['nota_tecnica'] ?? null);

        $check = $pdo->prepare("SELECT id FROM ejercicios WHERE id = ? AND usuario_id = ?");
        $check->execute([$id, $usuario['id']]);
        if (!$check->fetch()) {
            responderJSON(["error" => "Ejercicio no encontrado o sin permiso"], 404);
        }

        if ($conNotaTecnica) {
            $stmt = $pdo->prepare("UPDATE ejercicios SET nota_tecnica = ? WHERE id = ? AND usuario_id = ?");
            $stmt->execute([$notaTecnica, $id, $usuario['id']]);
        }

        responderJSON([
            "ok" => true,
            "id" => $id,
            "nota_tecnica" => $conNotaTecnica ? $notaTecnica : null
        ]);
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