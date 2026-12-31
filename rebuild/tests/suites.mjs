// Every executable test is classified here. New tests must declare their prerequisites;
// the runner never guesses them by searching source text.
const fast = [
  'auto_stop', 'battery_handling', 'blend_privacy', 'blender_discovery', 'blender_supervisor', 'build_failure', 'build_integrity', 'build_lock', 'cam_shutoff', 'compare', 'confirmation', 'control_pointers', 'directory_transaction',
  'eject_behavior', 'evidence', 'evidence_view', 'exterior_versions', 'fingerprint', 'fit_camera', 'frame_timing', 'gear_mesh', 'ledger', 'lists', 'master_list', 'motion_export', 'motion_rules', 'music', 'offline', 'operating',
  'operating_seek', 'parts_list_view', 'powered_drive', 'release_zip', 'render_quality', 'rig_links', 'secret_scan', 'spring_motion', 'stale_detection', 'stop_eject', 'tape', 'target_checks', 'test_runner', 'theme', 'transport_continuity', 'viewer_inputs', 'viewer_modules', 'view_links', 'xray',
];
const geometry = [
  'battery_attachments', 'cell_clearance', 'control_geometry', 'door_motion', 'drive_motion', 'drive_repairs', 'eject_motion', 'exploded_layout',
  'math', 'native_deformation', 'operability', 'operation_indicator', 'owner_geometry', 'plug_fit', 'stop_eject_geometry', 'terminal_ports', 'wiring_contacts', 'wiring_isolation', 'wiring_nets', 'workbench',
];
export const TEST_SUITES = [
  ...fast.map(name => ({file: `tests/test_${name}.mjs`, suite: 'fast'})),
  ...geometry.map(name => ({file: `tests/test_${name}.mjs`, suite: 'geometry', workingFiles: true})),
  {file: 'tests/test_model_controls.mjs', suite: 'geometry', workingFiles: true,
    parts: ['CTL-01', 'CTL-02', 'CTL-03', 'CTL-04', 'CTL-05', 'CTL-06', 'CTL-07', 'CTL-08']},
  {file: 'tests/reference/test_battery_housing.mjs', suite: 'reference', workingFiles: true},
  {file: 'tests/reference/test_shipped_evidence.mjs', suite: 'reference'},
  {file: 'tests/reference/test_target_measurements.mjs', suite: 'reference'},
].sort((a, b) => a.file.localeCompare(b.file));
