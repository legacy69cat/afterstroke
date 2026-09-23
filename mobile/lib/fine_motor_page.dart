import 'package:flutter/material.dart';

class FineMotorPage extends StatelessWidget {
  const FineMotorPage({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Мелкая моторика')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text(
          'Игры для пальцев',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 12),
        const Text('Крупные цели, свой темп и остановка в любой момент.'),
        const SizedBox(height: 20),
        _game(context, 'Ритм', 'Нажимайте на круг в такт', Icons.music_note),
        _game(
          context,
          'Две точки',
          'Коснитесь двух больших целей одновременно',
          Icons.touch_app,
        ),
        _game(
          context,
          'Щипок',
          'Сведите два пальца на экране',
          Icons.unfold_less,
        ),
        _game(
          context,
          'Тропа',
          'Проведите пальцем по широкой линии',
          Icons.gesture,
        ),
      ],
    ),
  );
  Widget _game(
    BuildContext c,
    String title,
    String text,
    IconData icon,
  ) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: ListTile(
      tileColor: Theme.of(c).colorScheme.surfaceContainerHighest,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      contentPadding: const EdgeInsets.all(16),
      leading: Icon(icon, size: 34),
      title: Text(title),
      subtitle: Text(text),
      onTap: () => Navigator.of(c).push(
        MaterialPageRoute<void>(builder: (_) => FineMotorGame(title: title)),
      ),
    ),
  );
}

class FineMotorGame extends StatefulWidget {
  const FineMotorGame({super.key, required this.title});
  final String title;
  @override
  State<FineMotorGame> createState() => _FineMotorGameState();
}

class _FineMotorGameState extends State<FineMotorGame> {
  int score = 0;
  final activePointers = <int>{};
  final trail = <Offset>[];
  double lastScale = 1;
  bool beat = true;
  @override
  Widget build(BuildContext c) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Text('Счёт: $score', style: Theme.of(c).textTheme.headlineMedium),
          const SizedBox(height: 24),
          Expanded(child: _gameField()),
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('Больно / трудно — остановить'),
          ),
        ],
      ),
    ),
  );

  Widget _gameField() {
    if (widget.title == 'Две точки') {
      return Listener(
        onPointerDown: (event) => setState(() {
          activePointers.add(event.pointer);
          if (activePointers.length == 2) score++;
        }),
        onPointerUp: (event) =>
            setState(() => activePointers.remove(event.pointer)),
        child: Row(
          children: [_circle('1'), const SizedBox(width: 24), _circle('2')],
        ),
      );
    }
    if (widget.title == 'Щипок') {
      return GestureDetector(
        onScaleUpdate: (details) {
          if (details.scale < .72 && lastScale >= .72) setState(() => score++);
          lastScale = details.scale;
        },
        child: const Center(
          child: Icon(Icons.unfold_less, size: 180, color: Colors.teal),
        ),
      );
    }
    if (widget.title == 'Тропа') {
      return Listener(
        onPointerMove: (event) =>
            setState(() => trail.add(event.localPosition)),
        child: CustomPaint(
          painter: _TrailPainter(trail),
          child: const SizedBox.expand(),
        ),
      );
    }
    return GestureDetector(
      onTap: () => setState(() {
        if (beat) score++;
        beat = !beat;
      }),
      child: Center(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          width: beat ? 180 : 120,
          height: beat ? 180 : 120,
          decoration: BoxDecoration(
            color: beat ? Colors.teal : Colors.teal.shade100,
            shape: BoxShape.circle,
          ),
          child: const Center(
            child: Text('Нажмите\nв ритм', textAlign: TextAlign.center),
          ),
        ),
      ),
    );
  }

  Widget _circle(String label) => Expanded(
    child: Container(
      decoration: BoxDecoration(
        color: Colors.teal.shade100,
        shape: BoxShape.circle,
      ),
      child: Center(child: Text(label, style: const TextStyle(fontSize: 48))),
    ),
  );
}

class _TrailPainter extends CustomPainter {
  _TrailPainter(this.points);
  final List<Offset> points;
  @override
  void paint(Canvas canvas, Size size) {
    final guide = Paint()
      ..color = Colors.teal.shade200
      ..strokeWidth = 36
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(
      Offset(30, size.height * .72),
      Offset(size.width - 30, size.height * .28),
      guide,
    );
    final ink = Paint()
      ..color = Colors.teal
      ..strokeWidth = 10
      ..strokeCap = StrokeCap.round;
    for (var i = 1; i < points.length; i++) {
      canvas.drawLine(points[i - 1], points[i], ink);
    }
  }

  @override
  bool shouldRepaint(_TrailPainter oldDelegate) => oldDelegate.points != points;
}
