import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class LocalStore extends ChangeNotifier {
  static final instance = LocalStore();
  SharedPreferences? _prefs;
  double textScale = 1;
  bool configured = false;
  List<Map<String, dynamic>> sessions = [];
  List<Map<String, dynamic>> wellbeing = [];

  Future<void> load() async {
    _prefs = await SharedPreferences.getInstance();
    textScale = (_prefs!.getDouble('textScale') ?? 1).clamp(1, 1.6);
    configured = _prefs!.getBool('configured') ?? false;
    try {
      sessions = (jsonDecode(_prefs!.getString('sessions') ?? '[]') as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    } catch (_) {
      sessions = [];
    }
    try {
      wellbeing = (jsonDecode(_prefs!.getString('wellbeing') ?? '[]') as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    } catch (_) {
      wellbeing = [];
    }
    notifyListeners();
  }

  Future<void> configure(double value) async {
    _prefs ??= await SharedPreferences.getInstance();
    if (!await _prefs!.setDouble('textScale', value) ||
        !await _prefs!.setBool('configured', true)) {
      throw StateError('Не удалось сохранить настройки');
    }
    textScale = value;
    configured = true;
    notifyListeners();
  }

  Future<void> saveSession(String title, int repetitions) async {
    _prefs ??= await SharedPreferences.getInstance();
    final next = [
      ...sessions,
      {
        'title': title,
        'repetitions': repetitions,
        'at': DateTime.now().toUtc().toIso8601String(),
        'source': 'self_report',
      },
    ];
    if (!await _prefs!.setString('sessions', jsonEncode(next))) {
      throw StateError('Не удалось сохранить занятие');
    }
    sessions = next;
    notifyListeners();
  }

  Future<void> saveWellbeing(Map<String, dynamic> entry) async {
    _prefs ??= await SharedPreferences.getInstance();
    final next = [
      ...wellbeing,
      {...entry, 'at': DateTime.now().toUtc().toIso8601String()},
    ];
    if (!await _prefs!.setString('wellbeing', jsonEncode(next))) {
      throw StateError('save');
    }
    wellbeing = next;
    notifyListeners();
  }
}

class ReadingSettings extends StatefulWidget {
  const ReadingSettings({super.key, this.onDone});
  final VoidCallback? onDone;
  @override
  State<ReadingSettings> createState() => _ReadingSettingsState();
}

class _ReadingSettingsState extends State<ReadingSettings> {
  double value = LocalStore.instance.textScale;
  bool saving = false;
  String? error;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Удобный размер текста')),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const Text(
            'Выберите размер. Он будет применён ко всему приложению. Системное увеличение текста также учитывается.',
          ),
          const SizedBox(height: 24),
          for (final option in [1.0, 1.3, 1.6])
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: OutlinedButton(
                onPressed: saving ? null : () => setState(() => value = option),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    '${value == option ? '✓ ' : ''}${option == 1
                        ? 'Обычный'
                        : option == 1.3
                        ? 'Крупный'
                        : 'Очень крупный'}',
                    style: Theme.of(context).textTheme.titleMedium
                        ?.copyWith(fontSize: 18 * option),
                  ),
                ),
              ),
            ),
          if (error != null) Text(error!),
          FilledButton(
            onPressed: saving
                ? null
                : () async {
                    setState(() {
                      saving = true;
                      error = null;
                    });
                    try {
                      await LocalStore.instance.configure(value);
                      if (!context.mounted) return;
                      if (widget.onDone != null) {
                        widget.onDone!();
                      } else {
                        Navigator.pop(context);
                      }
                    } catch (_) {
                      if (mounted) {
                        setState(
                          () => error =
                              'Не удалось сохранить. Повторите попытку.',
                        );
                      }
                    } finally {
                      if (mounted) setState(() => saving = false);
                    }
                  },
            child: const Text('Сохранить'),
          ),
        ],
      ),
    ),
  );
}
