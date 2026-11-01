<?php
require_once __DIR__ . '/config/auth_guard.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
}

$usuario = exigirUsuario($pdo);          // antes esta variable nunca se definía
$usuarioId = (int)$usuario['id'];
$input = leerBodyJSON();

if (!isset($input['ejercicios']) && !isset($input['rutinas'])) {
    responderJSON(["error" => "El JSON debe incluir \"ejercicios\" y/o \"rutinas\""], 400);
}

$listaEjercicios = is_array($input['ejercicios'] ?? null) ? $input['ejercicios'] : [];
$listaRutinas = is_array($input['rutinas'] ?? null) ? $input['rutinas'] : [];

if (count($listaEjercicios) > 500 || count($listaRutinas) > 50) {
    responderJSON(["error" => "Máximo 500 ejercicios y 50 rutinas por importación"], 400);
}

// Acepta 1-7 o el nombre del día en español ("Lunes", "miércoles"...)
function normalizarDia($valor) {
    if (is_numeric($valor)) {
        $n = (int)$valor;
        return ($n >= 1 && $n <= 7) ? $n : 0;
    }
    if (!is_string($valor)) return 0;
    $s = strtr(trim($valor), [
        'á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u',
        'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u'
    ]);
    $mapa = ['lunes' => 1, 'martes' => 2, 'miercoles' => 3, 'jueves' => 4, 'viernes' => 5, 'sabado' => 6, 'domingo' => 7];
    return $mapa[strtolower($s)] ?? 0;
}

$buscarEj = $pdo->prepare("SELECT id FROM ejercicios WHERE usuario_id = ? AND LOWER(nombre) = LOWER(?) LIMIT 1");
$crearEj = $pdo->prepare("INSERT INTO ejercicios (usuario_id, nombre, grupo_muscular, equipo) VALUES (?, ?, ?, ?) RETURNING id");

$resumen = ["ejercicios_nuevos" => 0, "rutinas_nuevas" => 0, "asignaciones" => 0];
$avisos = [];

// Devuelve el id del ejercicio (existente o recién creado) sin duplicar por nombre
$obtenerOCrearEjercicio = function ($nombre, $grupo, $equipo) use ($buscarEj, $crearEj, $usuarioId, &$resumen) {
    $buscarEj->execute([$usuarioId, $nombre]);
    $id = $buscarEj->fetchColumn();
    if ($id) return (int)$id;

    $crearEj->execute([$usuarioId, $nombre, $grupo ?: 'General', $equipo ?: 'Peso libre']);
    $resumen["ejercicios_nuevos"]++;
    return (int)$crearEj->fetchColumn();
};

try {
    $pdo->beginTransaction();

    // 1. Ejercicios
    foreach ($listaEjercicios as $i => $ej) {
        if (!is_array($ej)) continue;
        $nombre = texto($ej['nombre'] ?? '', 100);
        if (!$nombre) {
            $avisos[] = "Ejercicio #" . ($i + 1) . " sin nombre: omitido";
            continue;
        }
        $obtenerOCrearEjercicio($nombre, texto($ej['grupo_muscular'] ?? '', 50), texto($ej['equipo'] ?? '', 50));
    }

    // 2. Rutinas (usa dia_semana 1-7, igual que el resto de la app)
    $buscarRut = $pdo->prepare("SELECT id FROM rutinas WHERE usuario_id = ? AND dia_semana = ? AND LOWER(nombre) = LOWER(?) LIMIT 1");
    $crearRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, nombre, dia_semana) VALUES (?, ?, ?) RETURNING id");
    $buscarAsig = $pdo->prepare("SELECT 1 FROM rutina_ejercicios WHERE rutina_id = ? AND ejercicio_id = ?");
    $crearAsig = $pdo->prepare("INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos) VALUES (?, ?, ?, 120)");

    foreach ($listaRutinas as $i => $rutina) {
        if (!is_array($rutina)) continue;

        $dia = normalizarDia($rutina['dia'] ?? ($rutina['dia_semana'] ?? ''));
        $nombreRutina = texto($rutina['nombre_rutina'] ?? ($rutina['nombre'] ?? ''), 100);

        if (!$dia || !$nombreRutina) {
            $avisos[] = "Rutina #" . ($i + 1) . ": falta un día válido (lunes-domingo o 1-7) o el nombre: omitida";
            continue;
        }

        $buscarRut->execute([$usuarioId, $dia, $nombreRutina]);
        $rutinaId = $buscarRut->fetchColumn();
        if (!$rutinaId) {
            $crearRut->execute([$usuarioId, $nombreRutina, $dia]);
            $rutinaId = $crearRut->fetchColumn();
            $resumen["rutinas_nuevas"]++;
        }

        $items = is_array($rutina['ejercicios'] ?? null) ? array_slice($rutina['ejercicios'], 0, 100) : [];
        foreach ($items as $item) {
            if (!is_array($item)) continue;
            $nombreEj = texto($item['nombre'] ?? '', 100);
            if (!$nombreEj) continue;

            $series = (int)($item['series_objetivo'] ?? 3);
            if ($series < 1 || $series > 20) $series = 3;

            // Si el ejercicio no existía en el catálogo, se crea (antes se omitía en silencio)
            $ejercicioId = $obtenerOCrearEjercicio($nombreEj, texto($item['grupo_muscular'] ?? '', 50), texto($item['equipo'] ?? '', 50));

            $buscarAsig->execute([$rutinaId, $ejercicioId]);
            if ($buscarAsig->fetchColumn()) continue;   // ya estaba asignado: no duplicar

            $crearAsig->execute([$rutinaId, $ejercicioId, $series]);
            $resumen["asignaciones"]++;
        }
    }

    $pdo->commit();
    responderJSON([
        "exito" => true,
        "mensaje" => "Importación completada",
        "resumen" => $resumen,
        "avisos" => $avisos
    ]);
} catch (Exception $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('Error importando JSON: ' . $e->getMessage());
    responderJSON(["error" => "No se pudo importar: revisa el formato del archivo"], 500);
}
