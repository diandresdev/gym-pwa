<?php
require_once __DIR__ . '/config/auth_guard.php';
date_default_timezone_set('America/Lima');

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
    $diaSemana = (int)($_GET['dia_semana'] ?? date('N')); // 1 (Lunes) a 7 (Domingo)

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

    // Obtener los ejercicios asignados a esta rutina (incluyendo video_url si existe en BD)
    $stmtCol = $pdo->prepare("
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'ejercicios'
          AND column_name = 'video_url'
        LIMIT 1
    ");
    $stmtCol->execute();
    $campoVideo = $stmtCol->fetchColumn() ? 'e.video_url' : 'NULL AS video_url';

    $stmtEj = $pdo->prepare("
        SELECT re.ejercicio_id, e.nombre, e.grupo_muscular, {$campoVideo},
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

    $recortar = static function (string $txt, int $max): string {
        return function_exists('mb_substr') ? mb_substr($txt, 0, $max, 'UTF-8') : substr($txt, 0, $max);
    };

    $sesionId = trim((string)($input['sesion_id'] ?? ''));
    $sesionId = $sesionId !== '' ? $recortar($sesionId, 80) : ('ses_' . bin2hex(random_bytes(8)));

    $rutinaTxt = trim((string)($input['rutina_nombre'] ?? ''));
    $rutinaNombre = $rutinaTxt !== '' ? $recortar($rutinaTxt, 120) : null;

    $duracionSec = null;
    if (isset($input['duracion_sec']) && is_numeric($input['duracion_sec'])) {
        $duracionSec = max(0, (int)$input['duracion_sec']);
    }

    try {
        $pdo->beginTransaction();

        // Usar fecha actual de Perú (UTC-5) para evitar desfase con servidor UTC
        $stmtInsert = $pdo->prepare("
            INSERT INTO historial_series (
                usuario_id, ejercicio_id, fecha, numero_serie, peso, repeticiones, rir,
                sesion_id, rutina_nombre, duracion_sec
            )
            VALUES (?, ?, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date, ?, ?, ?, ?, ?, ?, ?)
        ");

        $guardadas = 0;
        foreach ($series as $s) {
            $ejercicioId = (int)($s['ejercicio_id'] ?? 0);
            $numSerie = (int)($s['numero_serie'] ?? 1);
            $peso = (float)($s['peso'] ?? 0);
            $reps = (int)($s['repeticiones'] ?? 0);
            $rir = (int)($s['rir'] ?? 0);

            if ($ejercicioId > 0 && $reps > 0) {
                $stmtInsert->execute([
                    $usuario['id'],
                    $ejercicioId,
                    $numSerie,
                    $peso,
                    $reps,
                    $rir,
                    $sesionId,
                    $rutinaNombre,
                    $duracionSec
                ]);
                $guardadas++;
            }
        }

        $pdo->commit();
        responderJSON(["mensaje" => "Se guardaron $guardadas series en tu historial"]);
    } catch (PDOException $e) {
        $pdo->rollBack();
        responderJSON(["error" => "Error al guardar el entrenamiento en NeonDB"], 500);
    }
}

responderJSON(["error" => "Método no permitido"], 405);
?>