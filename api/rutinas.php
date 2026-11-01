<?php
require_once __DIR__ . '/config/auth_guard.php';

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);

    $stmt = $pdo->prepare("
        SELECT id, nombre, dia_semana
        FROM rutinas
        WHERE usuario_id = ?
        ORDER BY dia_semana ASC, id ASC
    ");
    $stmt->execute([$targetId]);
    $rutinas = $stmt->fetchAll();

    $stmtDetalle = $pdo->prepare("
        SELECT re.id AS asignacion_id, re.ejercicio_id, e.nombre, e.grupo_muscular,
               re.series_objetivo, re.descanso_segundos, re.orden
        FROM rutina_ejercicios re
        INNER JOIN ejercicios e ON e.id = re.ejercicio_id
        WHERE re.rutina_id = ?
        ORDER BY re.orden ASC, re.id ASC
    ");

    foreach ($rutinas as &$r) {
        $stmtDetalle->execute([$r['id']]);
        $r['ejercicios'] = $stmtDetalle->fetchAll();
    }
    unset($r);

    responderJSON($rutinas);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = texto($input['accion'] ?? '', 30);

    if ($accion === 'crear_rutina') {
        $nombre = texto($input['nombre'] ?? '', 100);
        $dia = (int)($input['dia_semana'] ?? 1);

        if (!$nombre || $dia < 1 || $dia > 7) {
            responderJSON(["error" => "Datos de rutina inválidos"], 400);
        }

        $stmt = $pdo->prepare("
            INSERT INTO rutinas (usuario_id, nombre, dia_semana)
            VALUES (?, ?, ?)
            RETURNING id, nombre, dia_semana
        ");
        $stmt->execute([$usuario['id'], $nombre, $dia]);
        responderJSON($stmt->fetch(), 201);
    }

    if ($accion === 'asignar_ejercicio') {
        $rutinaId = (int)($input['rutina_id'] ?? 0);
        $ejercicioId = (int)($input['ejercicio_id'] ?? 0);
        $series = (int)($input['series_objetivo'] ?? 3);

        if ($series < 1 || $series > 20) {
            responderJSON(["error" => "Las series deben estar entre 1 y 20"], 400);
        }

        // La rutina Y el ejercicio deben pertenecer al usuario autenticado
        $check = $pdo->prepare("SELECT id FROM rutinas WHERE id = ? AND usuario_id = ?");
        $check->execute([$rutinaId, $usuario['id']]);
        if (!$check->fetch()) {
            responderJSON(["error" => "Rutina no encontrada o sin permiso"], 403);
        }
        if (!ejercicioEsDelUsuario($pdo, $ejercicioId, $usuario['id'])) {
            responderJSON(["error" => "Ejercicio no encontrado o sin permiso"], 403);
        }

        $stmt = $pdo->prepare("
            INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos)
            VALUES (?, ?, ?, 120)
            RETURNING id
        ");
        $stmt->execute([$rutinaId, $ejercicioId, $series]);
        responderJSON(["mensaje" => "Ejercicio asignado a la rutina"], 201);
    }

    if ($accion === 'eliminar_rutina') {
        $rutinaId = (int)($input['rutina_id'] ?? 0);
        // ON DELETE CASCADE: se borran también los ejercicios asignados a la rutina (el historial no)
        $stmt = $pdo->prepare("DELETE FROM rutinas WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$rutinaId, $usuario['id']]);
        responderJSON(["mensaje" => "Rutina eliminada"]);
    }

    if ($accion === 'quitar_ejercicio') {
        $asignacionId = (int)($input['asignacion_id'] ?? 0);
        $stmt = $pdo->prepare("
            DELETE FROM rutina_ejercicios
            WHERE id = ? AND rutina_id IN (SELECT id FROM rutinas WHERE usuario_id = ?)
        ");
        $stmt->execute([$asignacionId, $usuario['id']]);
        responderJSON(["mensaje" => "Ejercicio quitado de la rutina"]);
    }
}

responderJSON(["error" => "Acción no válida"], 400);
