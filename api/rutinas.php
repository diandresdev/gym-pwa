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

    responderJSON($rutinas);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = $input['accion'] ?? '';

    if ($accion === 'crear_rutina') {
        $nombre = trim($input['nombre'] ?? '');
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

        // Verifica que la rutina pertenezca al usuario autenticado
        $check = $pdo->prepare("SELECT id FROM rutinas WHERE id = ? AND usuario_id = ?");
        $check->execute([$rutinaId, $usuario['id']]);
        if (!$check->fetch()) {
            responderJSON(["error" => "Rutina no encontrada o sin permiso"], 403);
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
        $stmt = $pdo->prepare("DELETE FROM rutinas WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$rutinaId, $usuario['id']]);
        responderJSON(["mensaje" => "Rutina eliminada"]);
    }

    if ($accion === 'cargar_plantilla_torso_pierna') {
        $stmtCount = $pdo->prepare("SELECT COUNT(*) FROM rutinas WHERE usuario_id = ?");
        $stmtCount->execute([$usuario['id']]);
        if ((int)$stmtCount->fetchColumn() > 0) {
            responderJSON(["mensaje" => "Ya tienes rutinas configuradas", "creadas" => 0]);
        }

        $plantilla = [
            [
                'dia' => 2,
                'nombre' => 'Torso A',
                'ejercicios' => [
                    ['Press de Banca', 'Pecho', 4],
                    ['Remo con Barra', 'Espalda', 4],
                    ['Press Militar', 'Hombro', 3],
                    ['Jalón al Pecho', 'Espalda', 3],
                    ['Curl de Bíceps con Barra', 'Brazo', 3]
                ]
            ],
            [
                'dia' => 4,
                'nombre' => 'Pierna A',
                'ejercicios' => [
                    ['Sentadilla Libre', 'Pierna', 4],
                    ['Peso Muerto Rumano', 'Pierna', 3],
                    ['Prensa de 45°', 'Pierna', 3],
                    ['Curl Femoral', 'Pierna', 3],
                    ['Elevación de Talones', 'Pierna', 3]
                ]
            ],
            [
                'dia' => 6,
                'nombre' => 'Torso B',
                'ejercicios' => [
                    ['Press Inclinado con Mancuernas', 'Pecho', 4],
                    ['Remo en Polea Baja', 'Espalda', 4],
                    ['Elevaciones Laterales', 'Hombro', 3],
                    ['Face Pull', 'Espalda', 3],
                    ['Extensión de Tríceps en Polea', 'Brazo', 3]
                ]
            ],
            [
                'dia' => 7,
                'nombre' => 'Pierna B',
                'ejercicios' => [
                    ['Hip Thrust', 'Pierna', 4],
                    ['Sentadilla Libre', 'Pierna', 3],
                    ['Extensión de Cuádriceps', 'Pierna', 3],
                    ['Curl Femoral', 'Pierna', 3],
                    ['Elevación de Talones', 'Pierna', 3]
                ]
            ]
        ];

        try {
            $pdo->beginTransaction();

            $stmtBuscarEj = $pdo->prepare("SELECT id FROM ejercicios WHERE LOWER(nombre) = LOWER(?) AND usuario_id = ? LIMIT 1");
            $stmtCrearEj = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?) RETURNING id");
            $stmtCrearRut = $pdo->prepare("INSERT INTO rutinas (usuario_id, nombre, dia_semana) VALUES (?, ?, ?) RETURNING id");
            $stmtAsignar = $pdo->prepare("
                INSERT INTO rutina_ejercicios (rutina_id, ejercicio_id, series_objetivo, descanso_segundos, orden)
                VALUES (?, ?, ?, 120, ?)
            ");

            foreach ($plantilla as $rut) {
                $stmtCrearRut->execute([$usuario['id'], $rut['nombre'], $rut['dia']]);
                $rutId = $stmtCrearRut->fetchColumn();
                $orden = 1;
                foreach ($rut['ejercicios'] as [$ejNombre, $grupo, $series]) {
                    $stmtBuscarEj->execute([$ejNombre, $usuario['id']]);
                    $ejId = $stmtBuscarEj->fetchColumn();
                    if (!$ejId) {
                        $stmtCrearEj->execute([$ejNombre, $grupo, $usuario['id']]);
                        $ejId = $stmtCrearEj->fetchColumn();
                    }
                    $stmtAsignar->execute([$rutId, $ejId, $series, $orden]);
                    $orden++;
                }
            }

            $pdo->commit();
            responderJSON(["mensaje" => "Plantilla Torso/Pierna cargada (4 rutinas)", "creadas" => 4], 201);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            responderJSON(["error" => "No se pudo cargar la plantilla base"], 500);
        }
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
?>