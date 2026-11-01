<?php
require_once __DIR__ . '/config/auth_guard.php';

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
    $diaSemana = (int)($_GET['dia_semana'] ?? date('N')); // 1 (Lunes) a 7 (Domingo), según APP_TZ
    if ($diaSemana < 1 || $diaSemana > 7) {
        responderJSON(["error" => "Día de la semana inválido"], 400);
    }

    // Buscar la rutina programada para el día
    $stmtRutina = $pdo->prepare("
        SELECT id, nombre, dia_semana 
        FROM rutinas 
        WHERE usuario_id = ? AND dia_semana = ?
        ORDER BY id ASC LIMIT 1
    ");
    $stmtRutina->execute([$targetId, $diaSemana]);
    $rutina = $stmtRutina->fetch();

    if (!$rutina) {
        responderJSON(["rutina" => null, "ejercicios" => []]);
    }

    // Obtener los ejercicios asignados a esta rutina
    $stmtEj = $pdo->prepare("
        SELECT re.ejercicio_id, e.nombre, e.grupo_muscular, 
               re.series_objetivo, re.descanso_segundos
        FROM rutina_ejercicios re
        INNER JOIN ejercicios e ON e.id = re.ejercicio_id
        WHERE re.rutina_id = ?
        ORDER BY re.orden ASC, re.id ASC
    ");
    $stmtEj->execute([$rutina['id']]);
    $ejercicios = $stmtEj->fetchAll();

    // Consultas preparadas para buscar la marca de la sesión anterior
    $stmtUltimaFecha = $pdo->prepare("
        SELECT fecha FROM historial_series 
        WHERE usuario_id = ? AND ejercicio_id = ? 
        ORDER BY fecha DESC, id DESC LIMIT 1
    ");

    $stmtSeriesAnteriores = $pdo->prepare("
        SELECT numero_serie, peso, repeticiones, rir 
        FROM historial_series 
        WHERE usuario_id = ? AND ejercicio_id = ? AND fecha = ?
        ORDER BY numero_serie ASC
    ");

    foreach ($ejercicios as &$ej) {
        $stmtUltimaFecha->execute([$targetId, $ej['ejercicio_id']]);
        $filaFecha = $stmtUltimaFecha->fetch();

        if ($filaFecha) {
            $stmtSeriesAnteriores->execute([$targetId, $ej['ejercicio_id'], $filaFecha['fecha']]);
            $ej['marca_anterior'] = $stmtSeriesAnteriores->fetchAll();
            $ej['fecha_anterior'] = $filaFecha['fecha'];
        } else {
            $ej['marca_anterior'] = [];
            $ej['fecha_anterior'] = null;
        }
    }

    unset($ej);

    responderJSON([
        "rutina" => $rutina,
        "ejercicios" => $ejercicios
    ]);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $series = $input['series'] ?? [];

    if (empty($series) || !is_array($series)) {
        responderJSON(["error" => "No hay series completadas para guardar"], 400);
    }
    if (count($series) > 300) {
        responderJSON(["error" => "Demasiadas series en un solo guardado"], 400);
    }

    // Ejercicios que realmente pertenecen al usuario autenticado
    $stmtMios = $pdo->prepare("SELECT id FROM ejercicios WHERE usuario_id = ?");
    $stmtMios->execute([$usuario['id']]);
    $misEjercicios = array_flip(array_map('intval', array_column($stmtMios->fetchAll(), 'id')));

    try {
        $pdo->beginTransaction();

        // La fecha se calcula en la zona horaria del usuario (no en UTC), para que un
        // entreno de noche en Lima no quede guardado con la fecha del día siguiente.
        $stmtInsert = $pdo->prepare("
            INSERT INTO historial_series (usuario_id, ejercicio_id, fecha, numero_serie, peso, repeticiones, rir)
            VALUES (?, ?, (NOW() AT TIME ZONE ?::text)::date, ?, ?, ?, ?)
        ");

        $guardadas = 0;
        foreach ($series as $s) {
            if (!is_array($s)) continue;

            $ejercicioId = (int)($s['ejercicio_id'] ?? 0);
            $numSerie = (int)($s['numero_serie'] ?? 1);
            $peso = (float)($s['peso'] ?? 0);
            $reps = (int)($s['repeticiones'] ?? 0);
            $rir = (int)($s['rir'] ?? 0);

            if (!isset($misEjercicios[$ejercicioId])) continue;           // ejercicio ajeno o inexistente
            if ($reps < 1 || $reps > 1000) continue;
            if ($peso < 0 || $peso > 1000) continue;
            if ($numSerie < 1 || $numSerie > 50) continue;
            $rir = max(0, min(10, $rir));

            $stmtInsert->execute([
                $usuario['id'],
                $ejercicioId,
                APP_TZ,
                $numSerie,
                $peso,
                $reps,
                $rir
            ]);
            $guardadas++;
        }

        if ($guardadas === 0) {
            $pdo->rollBack();
            responderJSON(["error" => "Ninguna serie era válida; no se guardó nada"], 400);
        }

        $pdo->commit();
        responderJSON(["mensaje" => "Se guardaron $guardadas series en tu historial"]);
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('Error guardando entreno: ' . $e->getMessage());
        responderJSON(["error" => "Error al guardar el entrenamiento"], 500);
    }
}

responderJSON(["error" => "Método no permitido"], 405);