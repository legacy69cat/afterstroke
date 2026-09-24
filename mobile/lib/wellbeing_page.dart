import 'package:flutter/material.dart';

import 'local_store.dart';

class WellbeingPage extends StatefulWidget {
  const WellbeingPage({super.key});
  @override
  State<WellbeingPage> createState() => _WellbeingPageState();
}

class _WellbeingPageState extends State<WellbeingPage> {
  final form = GlobalKey<FormState>();
  final upper = TextEditingController();
  final lower = TextEditingController();
  final sleep = TextEditingController();
  String? mood;
  String? error;
  bool saving = false;
  @override
  void dispose() {
    upper.dispose();
    lower.dispose();
    sleep.dispose();
    super.dispose();
  }

  Widget field(
    String label,
    TextEditingController controller,
    double maximum, {
    bool decimal = false,
  }) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: TextFormField(
      controller: controller,
      keyboardType: TextInputType.numberWithOptions(decimal: decimal),
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
      validator: (value) {
        if (value == null || value.trim().isEmpty) return null;
        final parsed = double.tryParse(value.replaceAll(',', '.'));
        if (parsed == null ||
            !parsed.isFinite ||
            parsed < 0 ||
            parsed > maximum ||
            (!decimal && (parsed == 0 || parsed != parsed.roundToDouble()))) {
          return 'Проверьте введённое число';
        }
        return null;
      },
    ),
  );
  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    if (upper.text.isEmpty != lower.text.isEmpty) {
      setState(
        () => error = 'Укажите оба значения давления или оставьте оба пустыми.',
      );
      return;
    }
    if (upper.text.isEmpty && sleep.text.isEmpty && mood == null) {
      setState(() => error = 'Добавьте хотя бы одно значение.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await LocalStore.instance.saveWellbeing({
        'systolic': int.tryParse(upper.text),
        'diastolic': int.tryParse(lower.text),
        'sleep': double.tryParse(sleep.text.replaceAll(',', '.')),
        'mood': mood,
      });
      if (mounted) Navigator.pop(context);
    } catch (_) {
      if (mounted) {
        setState(() => error = 'Не удалось сохранить. Повторите попытку.');
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Самочувствие')),
    body: SafeArea(
      child: Form(
        key: form,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            const Text(
              'Все поля необязательны. Давление вводится с вашего тонометра; приложение его не измеряет.',
            ),
            field('Верхнее давление, мм рт. ст.', upper, 350),
            field('Нижнее давление, мм рт. ст.', lower, 250),
            field('Сон, часов', sleep, 24, decimal: true),
            const Text('Настроение'),
            Wrap(
              spacing: 8,
              children: [
                for (final option in ['Хорошее', 'Обычное', 'Плохое'])
                  ChoiceChip(
                    label: Text(option),
                    selected: mood == option,
                    onSelected: (_) => setState(() => mood = option),
                  ),
              ],
            ),
            if (error != null) Text(error!),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: saving ? null : save,
              child: const Text('Сохранить запись'),
            ),
          ],
        ),
      ),
    ),
  );
}
