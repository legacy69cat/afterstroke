import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

class HelpPage extends StatefulWidget {
  const HelpPage({super.key});
  @override
  State<HelpPage> createState() => _HelpPageState();
}

class _HelpPageState extends State<HelpPage> {
  final number = TextEditingController();
  String? status;
  bool ready = false;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      number.text = prefs.getString('helpPhone') ?? '';
      ready = true;
    });
  }

  @override
  void dispose() {
    number.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Связаться с близким')),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const Text(
            'Укажите номер близкого человека. Кнопка откроет телефон для звонка. Сообщение о вашем состоянии автоматически не передаётся.',
          ),
          const SizedBox(height: 20),
          TextField(
            controller: number,
            enabled: ready,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
              labelText: 'Номер телефона с кодом страны',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: !ready
                ? null
                : () async {
                    final phone = number.text.replaceAll(
                      RegExp(r'[\s()-]'),
                      '',
                    );
                    if (!RegExp(r'^\+?[0-9]{7,15}$').hasMatch(phone)) {
                      setState(
                        () => status = 'Проверьте номер: от 7 до 15 цифр.',
                      );
                      return;
                    }
                    try {
                      final prefs = await SharedPreferences.getInstance();
                      if (!await prefs.setString('helpPhone', phone)) {
                        throw StateError('save');
                      }
                      if (!mounted) return;
                      if (!await launchUrl(Uri(scheme: 'tel', path: phone))) {
                        throw StateError('call');
                      }
                    } catch (_) {
                      if (mounted) {
                        setState(
                          () => status =
                              'Не удалось открыть телефон. Наберите номер вручную: $phone. В симуляторе звонки недоступны.',
                        );
                      }
                    }
                  },
            child: const Text('Позвонить близкому'),
          ),
          if (status != null) Text(status!),
        ],
      ),
    ),
  );
}
