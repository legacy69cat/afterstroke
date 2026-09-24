import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MedicationPage extends StatefulWidget {
  const MedicationPage({super.key});
  @override
  State<MedicationPage> createState() => _MedicationPageState();
}

class _MedicationPageState extends State<MedicationPage> {
  final name = TextEditingController();
  final instructions = TextEditingController();
  final form = GlobalKey<FormState>();
  List<Map<String, dynamic>> medicines = [];
  String? error;
  bool ready = false;
  bool saving = false;
  TimeOfDay time = const TimeOfDay(hour: 9, minute: 0);
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final decoded = (jsonDecode(
        prefs.getString('medications') ?? '[]',
      ) as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (mounted) {
        setState(() {
          medicines = decoded;
          ready = true;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => error = 'Не удалось прочитать список. Повторите загрузку.',
        );
      }
    }
  }

  Future<void> persist(List<Map<String, dynamic>> next) async {
    setState(() {
      saving = true;
      error = null;
    });
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!await prefs.setString('medications', jsonEncode(next))) {
        throw StateError('save');
      }
      if (mounted) {
        setState(() {
          medicines = next;
          name.clear();
          instructions.clear();
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => error = 'Не удалось сохранить. Повторите попытку.');
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  String get today {
    final now = DateTime.now();
    return '${now.year}-${now.month}-${now.day}';
  }

  @override
  void dispose() {
    name.dispose();
    instructions.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Мои лекарства')),
    body: SafeArea(
      child: Form(
        key: form,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            const Text(
              'Перепишите название, дозу и время из назначения врача. Каждый приём добавьте отдельно. Здесь сохраняются ваши отметки; фоновые уведомления пока не подключены.',
            ),
            if (error != null) Text(error!),
            if (!ready)
              TextButton(
                onPressed: load,
                child: const Text('Повторить загрузку'),
              ),
            for (var i = 0; i < medicines.length; i++)
              ListTile(
                title: Text(
                  '${medicines[i]['name']} · ${medicines[i]['time']}',
                ),
                subtitle: Text(
                  '${medicines[i]['instructions']}\n${medicines[i]['lastTakenDate'] == today ? 'Сегодня отмечено как принято' : 'Сегодня приём не отмечен'}',
                ),
                trailing: IconButton(
                  tooltip: 'Отметить приём сегодня',
                  icon: Icon(
                    medicines[i]['lastTakenDate'] == today
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                  ),
                  onPressed:
                      !ready || saving || medicines[i]['lastTakenDate'] == today
                      ? null
                      : () async {
                          final confirm = await showDialog<bool>(
                            context: context,
                            builder: (context) => AlertDialog(
                              title: const Text('Подтвердить приём?'),
                              content: Text(
                                '${medicines[i]['name']}, ${medicines[i]['time']}. Отметка означает, что вы уже приняли препарат.',
                              ),
                              actions: [
                                TextButton(
                                  onPressed: () =>
                                      Navigator.pop(context, false),
                                  child: const Text('Отмена'),
                                ),
                                FilledButton(
                                  onPressed: () => Navigator.pop(context, true),
                                  child: const Text('Принято'),
                                ),
                              ],
                            ),
                          );
                          if (confirm != true || !mounted) return;
                          final next = medicines
                              .map((e) => Map<String, dynamic>.from(e))
                              .toList();
                          next[i]['lastTakenDate'] = today;
                          next[i]['events'] = [
                            ...(next[i]['events'] as List? ?? []),
                            DateTime.now().toUtc().toIso8601String(),
                          ];
                          await persist(next);
                        },
                ),
              ),
            const Divider(height: 32),
            TextFormField(
              controller: name,
              decoration: const InputDecoration(
                labelText: 'Название препарата',
              ),
              validator: (s) =>
                  s == null || s.trim().isEmpty ? 'Укажите название' : null,
            ),
            TextFormField(
              controller: instructions,
              decoration: const InputDecoration(
                labelText: 'Доза и указания из назначения',
              ),
              validator: (s) =>
                  s == null || s.trim().isEmpty ? 'Укажите назначение' : null,
            ),
            TextButton(
              onPressed: saving
                  ? null
                  : () async {
                      final picked = await showTimePicker(
                        context: context,
                        initialTime: time,
                      );
                      if (picked != null && mounted) {
                        setState(() => time = picked);
                      }
                    },
              child: Text(
                'Время: ${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}',
              ),
            ),
            FilledButton(
              onPressed: !ready || saving
                  ? null
                  : () async {
                      if (!form.currentState!.validate()) return;
                      await persist([
                        ...medicines,
                        {
                          'id': DateTime.now().microsecondsSinceEpoch
                              .toString(),
                          'name': name.text.trim(),
                          'instructions': instructions.text.trim(),
                          'time':
                              '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}',
                          'events': <String>[],
                        },
                      ]);
                    },
              child: const Text('Добавить приём'),
            ),
          ],
        ),
      ),
    ),
  );
}
