import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';

class CommunicationPage extends StatefulWidget {
  const CommunicationPage({super.key, this.practice = false});
  final bool practice;
  @override
  State<CommunicationPage> createState() => _CommunicationPageState();
}

class _CommunicationPageState extends State<CommunicationPage> {
  final voice = FlutterTts();
  String selected = '';
  String? error;
  int generation = 0;
  Future<void> speak(String phrase) async {
    final current = ++generation;
    setState(() {
      selected = phrase;
      error = null;
    });
    try {
      await voice.stop();
      await voice.setLanguage('ru-RU');
      await voice.setSpeechRate(0.35);
      if (!mounted || current != generation) return;
      final result = await voice.speak(phrase);
      if (result != 1 && mounted) {
        setState(
          () => error = 'Озвучка недоступна. Покажите текст собеседнику.',
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => error = 'Озвучка недоступна. Проверьте русский голос в настройках устройства.',
        );
      }
    }
  }

  @override
  void dispose() {
    generation++;
    voice.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final phrases = widget.practice
        ? <(IconData, String)>[
            (Icons.wb_sunny_outlined, 'Доброе утро'),
            (Icons.local_drink_outlined, 'Я хочу воды'),
            (Icons.favorite_outline, 'Спасибо за помощь'),
            (Icons.home_outlined, 'Я сегодня дома'),
          ]
        : <(IconData, String)>[
            (Icons.local_drink_outlined, 'Хочу пить'),
            (Icons.restaurant, 'Хочу есть'),
            (Icons.healing, 'Мне больно'),
            (Icons.wc, 'Нужен туалет'),
            (Icons.bedtime_outlined, 'Хочу отдохнуть'),
            (Icons.help_outline, 'Мне нужна помощь'),
            (Icons.check, 'Да'),
            (Icons.close, 'Нет'),
          ];
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.practice ? 'Речевая практика' : 'Карточки общения'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              widget.practice
                  ? 'Послушайте фразу и повторите в удобном темпе. Автоматическая оценка произношения пока недоступна.'
                  : 'Нажмите карточку, чтобы показать и произнести фразу.',
            ),
            const SizedBox(height: 16),
            if (selected.isNotEmpty)
              Semantics(
                liveRegion: true,
                child: Text(
                  selected,
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
              ),
            if (error != null) Text(error!),
            for (final phrase in phrases)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: FilledButton.tonalIcon(
                  onPressed: () => speak(phrase.$2),
                  icon: Icon(phrase.$1),
                  label: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(phrase.$2),
                  ),
                ),
              ),
            TextButton(
              onPressed: () {
                generation++;
                voice.stop();
              },
              child: const Text('Остановить озвучку'),
            ),
          ],
        ),
      ),
    );
  }
}
