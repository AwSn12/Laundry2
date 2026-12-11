import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../data/services/api_service.dart';

class _ChatMsg {
  final bool isUser;
  final String text;
  final bool isError;
  final bool fromFaq;
  _ChatMsg(this.isUser, this.text, {this.isError = false, this.fromFaq = false});
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  static const int _maxLen = 500;
  final _controller = TextEditingController();
  final _scroll = ScrollController();
  final List<_ChatMsg> _messages = [];
  bool _loading = false;

  static const _suggestions = [
    'Bagaimana cara memesan laundry?',
    'Bagaimana cara pakai promo?',
    'Metode pembayaran apa saja?',
  ];

  @override
  void dispose() {
    _controller.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(
          _scroll.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _send(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _loading) return;
    if (text.length > _maxLen) {
      setState(() => _messages.add(_ChatMsg(false, 'Pesan terlalu panjang (maksimal $_maxLen karakter).', isError: true)));
      _scrollToEnd();
      return;
    }
    final history = _messages
        .where((m) => !m.isError)
        .map((m) => {'role': m.isUser ? 'user' : 'model', 'text': m.text})
        .toList();
    setState(() {
      _messages.add(_ChatMsg(true, text));
      _loading = true;
    });
    _controller.clear();
    _scrollToEnd();
    try {
      final res = await ApiService.aiChat(text, history);
      if (!mounted) return;
      setState(() => _messages.add(_ChatMsg(false, '${res['reply'] ?? ''}', fromFaq: res['source'] == 'faq')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _messages.add(_ChatMsg(false, ApiService.errorMessage(e), isError: true)));
    } finally {
      if (mounted) setState(() => _loading = false);
      _scrollToEnd();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.bgLight,
      appBar: AppBar(
        backgroundColor: AppTheme.primary,
        foregroundColor: Colors.white,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Asisten RAVLaundry', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w800)),
            Text('AI • bukan manusia', style: GoogleFonts.inter(fontSize: 11)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'FAQ',
            icon: const Icon(Icons.menu_book_outlined),
            onPressed: () => context.push('/faq'),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: _messages.isEmpty
                  ? _buildEmpty()
                  : ListView.builder(
                      controller: _scroll,
                      padding: const EdgeInsets.all(12),
                      itemCount: _messages.length + (_loading ? 1 : 0),
                      itemBuilder: (_, i) {
                        if (i == _messages.length) return _buildTyping();
                        return _buildBubble(_messages[i]);
                      },
                    ),
            ),
            _buildInput(),
          ],
        ),
      ),
    );
  }

  Widget _buildEmpty() {
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const SizedBox(height: 24),
        const Icon(Icons.smart_toy_outlined, size: 56, color: AppTheme.primaryLight),
        const SizedBox(height: 12),
        Text(
          'Halo! Tanyakan seputar cara memesan, pembayaran, promo, dan tracking.',
          textAlign: TextAlign.center,
          style: GoogleFonts.inter(fontSize: 14, color: AppTheme.textMid),
        ),
        const SizedBox(height: 20),
        ..._suggestions.map(
          (s) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: OutlinedButton(
              onPressed: () => _send(s),
              style: OutlinedButton.styleFrom(
                foregroundColor: AppTheme.primary,
                side: const BorderSide(color: AppTheme.border),
                backgroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: Text(s, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600)),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildBubble(_ChatMsg m) {
    final bg = m.isUser
        ? AppTheme.primary
        : (m.isError ? const Color(0xFFFEF2F2) : Colors.white);
    final fg = m.isUser ? Colors.white : (m.isError ? AppTheme.error : AppTheme.textDark);
    return Align(
      alignment: m.isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.8),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(m.isUser ? 16 : 4),
            bottomRight: Radius.circular(m.isUser ? 4 : 16),
          ),
          border: m.isUser ? null : Border.all(color: AppTheme.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(m.text, style: GoogleFonts.inter(fontSize: 13, color: fg, height: 1.4)),
            if (m.fromFaq)
              GestureDetector(
                onTap: () => context.push('/faq'),
                child: Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Lihat semua FAQ →',
                      style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.primary)),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildTyping() {
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.primary)),
            const SizedBox(width: 8),
            Text('Mengetik...', style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid)),
          ],
        ),
      ),
    );
  }

  Widget _buildInput() {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: AppTheme.border))),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _controller,
              maxLength: _maxLen,
              minLines: 1,
              maxLines: 3,
              textInputAction: TextInputAction.send,
              onSubmitted: _send,
              decoration: InputDecoration(
                counterText: '',
                hintText: 'Tulis pertanyaan...',
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
          const SizedBox(width: 8),
          IconButton.filled(
            onPressed: _loading ? null : () => _send(_controller.text),
            style: IconButton.styleFrom(backgroundColor: AppTheme.primary),
            icon: const Icon(Icons.send_rounded, color: Colors.white, size: 20),
            tooltip: 'Kirim',
          ),
        ],
      ),
    );
  }
}
