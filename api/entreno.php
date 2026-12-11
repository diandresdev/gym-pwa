<?php
require_once __DIR__ . '/config/auth_guard.php';
date_default_timezone_set('America/Lima');

function obtenerColumnasOpcionalesEjercicios($pdo) {
    static $cols = null;
    if ($cols !== null) {
        return $cols;
    }
    $stmt = $pdo->prepare("
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'ejercicios'
          AND column_name IN ('video_url', 'nota_tecnica')
    ");
    $stmt->execute();
    $lista = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
    $cols = array_flip($lista);
    return $cols;
}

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

    // Obtener los ejercicios asignados a esta rutina (incluyendo video_url y nota_tecnica si existen en BD)
    $colsEj = obtenerColumnasOpcionalesEjercicios($pdo);
    $campoVideo = isset($colsEj['video_url']) ? 'e.video_url' : 'NULL AS video_url';
    $campoNota = isset($colsEj['nota_tecnica']) ? 'e.nota_tecnica' : 'NULL AS nota_tecnica';

    $stmtEj = $pdo->prepare("
        SELECT re.ejercicio_id, e.nombre, e.grupo_muscular, {$campoVideo}, {$campoNota},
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

    $sesionIdEnviado = trim((string)($input['sesion_id'] ?? ''));
    $sesionId = $sesionIdEnviado !== '' ? $recortar($sesionIdEnviado, 80) : ('ses_' . bin2hex(random_bytes(8)));

    if ($sesionIdEnviado !== '') {
        $stmtDup = $pdo->prepare("SELECT 1 FROM historial_series WHERE usuario_id = ? AND sesion_id = ? LIMIT 1");
        $stmtDup->execute([$usuario['id'], $sesionId]);
        if ($stmtDup->fetchColumn()) {
            responderJSON([
                "ok" => true,
                "duplicada" => true,
                "mensaje" => "Sesión ya sincronizada"
            ]);
        }
    }

    $rutinaTxt = trim((string)($input['rutina_nombre'] ?? ''));
    $rutinaNombre = $rutinaTxt !== '' ? $recortar($rutinaTxt, 120) : null;

    $duracionSec = null;
    if (isset($input['duracion_sec']) && is_numeric($input['duracion_sec'])) {
        $duracionSec = max(0, (int)$input['duracion_sec']);
    }

    $seriesLimpias = [];
    $notasPorEjercicio = [];
    foreach ($series as $s) {
        if (!is_array($s)) {
            responderJSON(["error" => "Formato de serie no válido"], 400);
        }

        $ejercicioId = (isset($s['ejercicio_id']) && is_numeric($s['ejercicio_id'])) ? (int)$s['ejercicio_id'] : 0;
        $numSerie = (isset($s['numero_serie']) && is_numeric($s['numero_serie'])) ? (int)$s['numero_serie'] : 1;
        $pesoRaw = $s['peso'] ?? null;
        $repsRaw = $s['repeticiones'] ?? null;

        if ($ejercicioId <= 0) {
            responderJSON(["error" => "Ejercicio no válido en la sesión"], 400);
        }
        if ($numSerie < 1 || $numSerie > 100) {
            responderJSON(["error" => "Número de serie fuera de rango (1-100)"], 400);
        }
        if (!is_numeric($pesoRaw)) {
            responderJSON(["error" => "Peso no válido"], 400);
        }
        $peso = (float)$pesoRaw;
        if ($peso < 0 || $peso > 1500) {
            responderJSON(["error" => "Peso fuera de rango permitido (0-1500 kg)"], 400);
        }
        if (!is_numeric($repsRaw)) {
            responderJSON(["error" => "Repeticiones no válidas"], 400);
        }
        $reps = (int)$repsRaw;
        if ($reps < 1 || $reps > 500) {
            responderJSON(["error" => "Repeticiones fuera de rango permitido (1-500)"], 400);
        }

        $rir = null;
        if (array_key_exists('rir', $s) && $s['rir'] !== null && $s['rir'] !== '') {
            if (!is_numeric($s['rir'])) {
                responderJSON(["error" => "RIR debe ser numérico"], 400);
            }
            $rirVal = (int)$s['rir'];
            if ($rirVal < 0 || $rirVal > 10) {
                responderJSON(["error" => "RIR fuera de rango permitido (0-10)"], 400);
            }
            $rir = $rirVal;
        }

        $seriesLimpias[] = [
            'ejercicio_id' => $ejercicioId,
            'numero_serie' => $numSerie,
            'peso' => $peso,
            'repeticiones' => $reps,
            'rir' => $rir
        ];

        $notaSerie = trim((string)($s['nota_tecnica'] ?? $s['nota'] ?? ''));
        if ($notaSerie !== '') {
            $notasPorEjercicio[$ejercicioId] = $recortar($notaSerie, 500);
        }
    }

    if (!empty($input['notas']) && is_array($input['notas'])) {
        foreach ($input['notas'] as $ejKey => $notaRaw) {
            if (!is_numeric($ejKey)) continue;
            $ejIdNota = (int)$ejKey;
            $notaTxt = trim((string)$notaRaw);
            if ($ejIdNota > 0 && $notaTxt !== '') {
                $notasPorEjercicio[$ejIdNota] = $recortar($notaTxt, 500);
            }
        }
    }

    $idsUnicos = array_values(array_unique(array_merge(
        array_column($seriesLimpias, 'ejercicio_id'),
        array_keys($notasPorEjercicio)
    )));
    if (empty($seriesLimpias) || empty($idsUnicos)) {
        responderJSON(["error" => "No hay series válidas para guardar"], 400);
    }

    $placeholders = implode(',', array_fill(0, count($idsUnicos), '?'));
    $stmtCheckEj = $pdo->prepare("SELECT id FROM ejercicios WHERE usuario_id = ? AND id IN ($placeholders)");
    $stmtCheckEj->execute(array_merge([$usuario['id']], $idsUnicos));
    $idsPropios = $stmtCheckEj->fetchAll(PDO::FETCH_COLUMN);
    if (count($idsPropios) !== count($idsUnicos)) {
        responderJSON(["error" => "Uno o más ejercicios no te pertenecen o no existen"], 403);
    }

    $colsEj = obtenerColumnasOpcionalesEjercicios($pdo);
    $conNotaTecnica = isset($colsEj['nota_tecnica']);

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
        foreach ($seriesLimpias as $s) {
            $stmtInsert->execute([
                $usuario['id'],
                $s['ejercicio_id'],
                $s['numero_serie'],
                $s['peso'],
                $s['repeticiones'],
                $s['rir'],
                $sesionId,
                $rutinaNombre,
                $duracionSec
            ]);
            $guardadas++;
        }

        if ($conNotaTecnica && !empty($notasPorEjercicio)) {
            $stmtNota = $pdo->prepare("UPDATE ejercicios SET nota_tecnica = ? WHERE id = ? AND usuario_id = ?");
            foreach ($notasPorEjercicio as $ejIdNota => $notaTxt) {
                $stmtNota->execute([$notaTxt, $ejIdNota, $usuario['id']]);
            }
        }

        $pdo->commit();
        responderJSON(["ok" => true, "mensaje" => "Se guardaron $guardadas series en tu historial"]);
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log("Error al guardar entrenamiento: " . $e->getMessage());
        responderJSON(["error" => "Error al guardar el entrenamiento en NeonDB"], 500);
    }
}

responderJSON(["error" => "Método no permitido"], 405);
?>