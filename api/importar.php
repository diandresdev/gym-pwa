<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/config/auth_guard.php';

// Asegurar que solo acepte peticiones POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
}

$input = leerBodyJSON();
$usuario_id = $usuarioActual['id']; // Obtenido del token de sesión

if (!isset($input['ejercicios']) && !isset($input['rutinas'])) {
    responderJSON(["error" => "El JSON no contiene estructura válida"], 400);
}

try {
    $pdo->beginTransaction();

    // 1. Importar ejercicios si vienen en el JSON
    if (isset($input['ejercicios']) && is_array($input['ejercicios'])) {
        $stmtEj = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING");
        foreach ($input['ejercicios'] as $ej) {
            $nombre = trim($ej['nombre'] ?? '');
            $grupo = trim($ej['grupo_muscular'] ?? 'General');
            if (!empty($nombre)) {
                $stmtEj->execute([$nombre, $grupo, $usuario_id]);
            }
        }
    }

    // 2. Importar rutinas si vienen en el JSON
    if (isset($input['rutinas']) && is_array($input['rutinas'])) {
        foreach ($input['rutinas'] as $rutina) {
            $dia = trim($rutina['dia'] ?? '');
            $nombreRutina = trim($rutina['nombre_rutina'] ?? '');
            
            if (!empty($dia) && !empty($nombreRutina)) {
                // Insertar o recuperar el día de rutina
                $stmtRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, dia, nombre) VALUES (?, ?, ?) RETURNING id");
                $stmtRut->execute([$usuario_id, $dia, $nombreRutina]);
                $rutinaId = $stmtRut->fetchColumn();

                // Insertar ejercicios asociados a la rutina
                if (isset($rutina['ejercicios']) && is_array($rutina['ejercicios'])) {
                    $stmtAsig = $pdo->prepare("INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo) SELECT ?, id, ? FROM ejercicios WHERE nombre = ? AND usuario_id = ?");
                    foreach ($rutina['ejercicios'] as $item) {
                        $nombreEj = trim($item['nombre'] ?? '');
                        $series = intval($item['series_objetivo'] ?? 3);
                        $stmtAsig->execute([$rutinaId, $series, $nombreEj, $usuario_id]);
                    }
                }
            }
        }
    }

    $pdo->commit();
    responderJSON(["exito" => true, "mensaje" => "Datos importados correctamente"]);

} catch (Exception $e) {
    $pdo->rollBack();
    responderJSON(["error" => "Error al procesar el JSON: " . $e->getMessage()], 500);
}
?>