import 'package:flutter/material.dart';
import 'api_client.dart';
import 'management_page.dart';
import 'home_screen.dart' as original;
import 'package:google_fonts/google_fonts.dart';

void main() => runApp(const MediGo());

class MediGo extends StatelessWidget {
  const MediGo({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'MediGo', debugShowCheckedModeBanner: false,
    theme: ThemeData(scaffoldBackgroundColor: Colors.white, colorSchemeSeed: Colors.blue, useMaterial3: true, fontFamily: GoogleFonts.cairo().fontFamily),
    home: const PreviewNavigation(),
    builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
  );
}

class PreviewNavigation extends StatelessWidget {
  const PreviewNavigation({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    body: const original.HomePage(),
    bottomNavigationBar: SafeArea(child: Wrap(alignment: WrapAlignment.center, children: [
      TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DoctorsPage())), child: const Text('بحث الأطباء')),
      TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QuestionsPage())), child: const Text('أسئلتي')),
      TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QuestionsPage(doctorMode: true))), child: const Text('رد الطبيب (اختبار)')),
      TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ManagementPage(doctors: true))), child: const Text('إدارة الأطباء')),
      TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ManagementPage(doctors: false))), child: const Text('إدارة التخصصات')),
    ])),
  );
}

class DoctorsPage extends StatefulWidget {
  const DoctorsPage({super.key});
  @override
  State<DoctorsPage> createState() => _DoctorsPageState();
}
class _DoctorsPageState extends State<DoctorsPage> {
  final search = TextEditingController();
  String specialty = '', sort = 'id';
  int page = 1;
  late Future<List<Map<String, dynamic>>> doctors;
  late Future<List<Map<String, dynamic>>> specialties;
  @override
  void initState() { super.initState(); specialties = ApiClient.list('/specialties'); doctors = load(); }
  Future<List<Map<String, dynamic>>> load() => ApiClient.list('/doctors?${Uri(queryParameters: {'search': search.text, 'specialty': specialty, 'sort': sort, 'page': '$page', 'limit': '10'}).query}');
  void refresh({bool reset = false}) { setState(() { if (reset) page = 1; doctors = load(); }); }
  @override
  void dispose() { search.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('الأطباء')), body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 900), child: Padding(padding: const EdgeInsets.all(16), child: Column(children: [
    TextField(controller: search, decoration: const InputDecoration(labelText: 'اسم الطبيب', prefixIcon: Icon(Icons.search)), onSubmitted: (_) => refresh(reset: true)),
    FutureBuilder<List<Map<String, dynamic>>>(future: specialties, builder: (context, snap) {
      if (snap.hasError) return Text('تعذر تحميل التخصصات: ${snap.error}');
      if (!snap.hasData) return const LinearProgressIndicator();
      final names = snap.data!.map((s) => s['name'].toString()).toSet();
      return DropdownButton<String>(isExpanded: true, value: specialty, items: [const DropdownMenuItem(value: '', child: Text('كل التخصصات')), for (final name in names) DropdownMenuItem(value: name, child: Text(name, overflow: TextOverflow.ellipsis))], onChanged: (v) { specialty = v ?? ''; refresh(reset: true); });
    }),
    Wrap(spacing: 12, children: [DropdownButton<String>(value: sort, items: const [DropdownMenuItem(value: 'id', child: Text('الافتراضي')), DropdownMenuItem(value: 'rating', child: Text('الأعلى تقييماً')), DropdownMenuItem(value: 'reviews', child: Text('الأكثر مراجعات')), DropdownMenuItem(value: 'name', child: Text('الاسم تصاعدياً')), DropdownMenuItem(value: 'name-desc', child: Text('الاسم تنازلياً'))], onChanged: (v) { sort = v!; refresh(reset: true); }), FilledButton(onPressed: () => refresh(reset: true), child: const Text('بحث'))]),
    Expanded(child: FutureBuilder<List<Map<String, dynamic>>>(future: doctors, builder: (context, snap) {
      if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
      if (snap.hasError) return Center(child: Text('${snap.error}'));
      final rows = snap.data ?? [];
      if (rows.isEmpty) return const Center(child: Text('لا توجد نتائج'));
      return ListView(children: [for (final d in rows) Card(child: ListTile(leading: const Icon(Icons.person), title: Text('${d['name']}'), subtitle: Text('${d['specialty']}'), onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => DoctorPage(id: d['id'] as int)))))]);
    })),
    Row(mainAxisAlignment: MainAxisAlignment.center, children: [TextButton(onPressed: page > 1 ? () { page--; refresh(); } : null, child: const Text('السابق')), Text('$page'), FutureBuilder<List<Map<String, dynamic>>>(future: doctors, builder: (_, s) => TextButton(onPressed: s.connectionState == ConnectionState.done && (s.data?.length ?? 0) == 10 ? () { page++; refresh(); } : null, child: const Text('التالي')))]),
  ])))));
}

class DoctorPage extends StatefulWidget {
  final int id;
  const DoctorPage({super.key, required this.id});
  @override
  State<DoctorPage> createState() => _DoctorPageState();
}
class _DoctorPageState extends State<DoctorPage> {
  late Future<dynamic> doctor, reviews;
  final comment = TextEditingController();
  int rating = 5;
  bool busy = false;
  @override
  void initState() { super.initState(); doctor = ApiClient.request('/doctors/${widget.id}'); reviews = ApiClient.request('/doctors/${widget.id}/reviews'); }
  @override
  void dispose() { comment.dispose(); super.dispose(); }
  Future<void> submit() async {
    setState(() => busy = true);
    try {
      await ApiClient.request('/doctors/${widget.id}/reviews', method: 'POST', body: {'patientId': 900002, 'rating': rating, 'comment': comment.text.trim().isEmpty ? null : comment.text.trim()});
      if (!mounted) return;
      comment.clear(); setState(() { reviews = ApiClient.request('/doctors/${widget.id}/reviews'); });
    } catch (e) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
    finally { if (mounted) setState(() => busy = false); }
  }
  Future<void> changeReview(Map review, bool remove) async {
    if (busy) return;
    Map<String, dynamic>? body;
    if (remove) {
      final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(title: const Text('حذف التقييم؟'), actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')), TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('حذف'))]));
      if (yes != true) return;
      body = {'patientId': 900002};
    } else {
      body = await showDialog<Map<String, dynamic>>(context: context, builder: (_) => ReviewEditDialog(review: review));
    }
    if (!mounted || body == null) return;
    setState(() => busy = true);
    try {
      await ApiClient.request('/reviews/${review['id']}', method: remove ? 'DELETE' : 'PATCH', body: body);
      if (mounted) setState(() { reviews = ApiClient.request('/doctors/${widget.id}/reviews'); });
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally { if (mounted) setState(() => busy = false); }
  }
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('تفاصيل الطبيب')), body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 800), child: ListView(padding: const EdgeInsets.all(20), children: [
    FutureBuilder<dynamic>(future: doctor, builder: (_, s) { if (s.hasError) return Text('${s.error}'); if (!s.hasData) return const LinearProgressIndicator(); return ListTile(leading: const Icon(Icons.person, size: 48), title: Text('${s.data['name']}'), subtitle: Text('${s.data['specialty']}')); }),
    const Divider(), const Text('التقييمات'),
    FutureBuilder<dynamic>(future: reviews, builder: (_, s) { if (s.hasError) return Text('${s.error}'); if (!s.hasData) return const LinearProgressIndicator(); final data = s.data as Map; return Column(children: [Text('المتوسط: ${data['average']} — العدد: ${data['count']}'), for (final r in data['reviews'] as List) Card(child: Column(children: [ListTile(title: Text('${r['rating']} / 5'), subtitle: Text('${r['comment'] ?? ''}')), if (r['isDemoOwner'] == true) Wrap(children: [TextButton(onPressed: busy ? null : () => changeReview(r as Map, false), child: const Text('تعديل')), TextButton(onPressed: busy ? null : () => changeReview(r as Map, true), child: const Text('حذف'))])]))]); }),
    const Divider(), const Text('إضافة تقييم تجريبي'),
    DropdownButton<int>(value: rating, items: [for (int i = 1; i <= 5; i++) DropdownMenuItem(value: i, child: Text('$i / 5'))], onChanged: (v) => setState(() => rating = v!)),
    TextField(controller: comment, maxLength: 500, decoration: const InputDecoration(labelText: 'تعليق تجريبي')),
    FilledButton(onPressed: busy ? null : submit, child: const Text('إرسال')),
  ]))));
}

class QuestionsPage extends StatefulWidget {
  final bool doctorMode;
  const QuestionsPage({super.key, this.doctorMode = false});
  @override
  State<QuestionsPage> createState() => _QuestionsPageState();
}
class _QuestionsPageState extends State<QuestionsPage> {
  final text = TextEditingController();
  int? selected;
  bool busy = false;
  late Future<List<Map<String, dynamic>>> choices, questions;
  @override
  void initState() { super.initState(); choices = ApiClient.list(widget.doctorMode ? '/doctors' : '/specialties'); questions = widget.doctorMode ? Future.value([]) : ApiClient.list('/questions/patient/900002'); }
  @override
  void dispose() { text.dispose(); super.dispose(); }
  void refresh() { setState(() { questions = widget.doctorMode ? (selected == null ? Future.value([]) : ApiClient.list('/questions/doctor/$selected')) : ApiClient.list('/questions/patient/900002'); }); }
  Future<void> submit([int? questionId, String? reply]) async {
    final message = (reply ?? text.text).trim();
    if (selected == null || message.isEmpty) return;
    setState(() => busy = true);
    try {
      if (widget.doctorMode) { await ApiClient.request('/questions/$questionId/answer', method: 'PATCH', body: {'doctorId': selected, 'answer': message}); }
      else { await ApiClient.request('/questions', method: 'POST', body: {'patientId': 900002, 'specialtyId': selected, 'question': message}); }
      if (!mounted) return;
      text.clear(); refresh(); ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(widget.doctorMode ? 'تم إرسال الرد' : 'تم إرسال السؤال')));
    } catch (e) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
    finally { if (mounted) setState(() => busy = false); }
  }
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: Text(widget.doctorMode ? 'الرد على الأسئلة' : 'اسأل طبيب')), body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 800), child: ListView(padding: const EdgeInsets.all(20), children: [
    const Text('اختبار محلي فقط — لا تدخل بيانات طبية حقيقية'),
    FutureBuilder<List<Map<String, dynamic>>>(future: choices, builder: (_, s) { if (s.hasError) return Text('${s.error}'); if (!s.hasData) return const LinearProgressIndicator(); return DropdownButton<int>(isExpanded: true, hint: Text(widget.doctorMode ? 'اختر الطبيب' : 'اختر التخصص'), value: selected, items: [for (final item in s.data!) DropdownMenuItem(value: item['id'] as int, child: Text(widget.doctorMode ? '${item['name']} — ${item['specialty']}' : '${item['name']}', overflow: TextOverflow.ellipsis))], onChanged: busy ? null : (v) { selected = v; refresh(); }); }),
    if (!widget.doctorMode) TextField(controller: text, maxLines: 3, decoration: InputDecoration(labelText: widget.doctorMode ? 'الرد التجريبي' : 'السؤال التجريبي')),
    if (!widget.doctorMode) FilledButton(onPressed: busy ? null : () => submit(), child: const Text('إرسال السؤال')),
    const Divider(),
    FutureBuilder<List<Map<String, dynamic>>>(future: questions, builder: (_, s) { if (s.hasError) return Text('${s.error}'); if (s.connectionState != ConnectionState.done) return const LinearProgressIndicator(); if (s.data?.isEmpty ?? true) return Text(widget.doctorMode ? 'لا توجد أسئلة لهذا الطبيب. اختر طبيباً من تخصص السؤال.' : 'لا توجد أسئلة بعد'); return Column(children: [for (final q in s.data ?? []) Card(child: ListTile(title: Text('${q['question']}'), subtitle: Text("رقم السؤال: ${q['id']} — المريض: ${q['patientId']}\n${q['createdAt'] ?? ''}\n${q['answer'] ?? 'بانتظار الرد'}"), trailing: widget.doctorMode && q['answer'] == null ? TextButton(onPressed: busy ? null : () async { final reply = await showDialog<String>(context: context, builder: (_) => AnswerDialog(question: q)); if (reply != null && mounted) await submit(q['id'] as int, reply); }, child: const Text('إرسال الرد')) : null))]); }),
  ]))));
}

class ReviewEditDialog extends StatefulWidget {
  final Map review;
  const ReviewEditDialog({super.key, required this.review});
  @override
  State<ReviewEditDialog> createState() => _ReviewEditDialogState();
}
class _ReviewEditDialogState extends State<ReviewEditDialog> {
  late int rating;
  late TextEditingController comment;
  @override
  void initState() { super.initState(); rating = widget.review['rating'] as int; comment = TextEditingController(text: widget.review['comment']?.toString() ?? ''); }
  @override
  void dispose() { comment.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => AlertDialog(title: const Text('تعديل التقييم'), content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
    DropdownButton<int>(value: rating, items: [for (int i = 1; i <= 5; i++) DropdownMenuItem(value: i, child: Text('$i / 5'))], onChanged: (v) => setState(() => rating = v!)),
    TextField(controller: comment, maxLength: 500, maxLines: 3),
  ])), actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')), FilledButton(onPressed: () => Navigator.pop(context, {'patientId': 900002, 'rating': rating, 'comment': comment.text.trim().isEmpty ? null : comment.text.trim()}), child: const Text('حفظ'))]);
}

class AnswerDialog extends StatefulWidget {
  final Map question;
  const AnswerDialog({super.key, required this.question});
  @override State<AnswerDialog> createState() => _AnswerDialogState();
}
class _AnswerDialogState extends State<AnswerDialog> {
  final answer = TextEditingController();
  @override void dispose() { answer.dispose(); super.dispose(); }
  @override Widget build(BuildContext context) => AlertDialog(
    title: Text('الرد على السؤال رقم ${widget.question['id']}'),
    content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [Text('${widget.question['question']}'), TextField(controller: answer, maxLines: 4, maxLength: 4000, decoration: const InputDecoration(labelText: 'الرد'))])),
    actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')), FilledButton(onPressed: () { if (answer.text.trim().isNotEmpty) Navigator.pop(context, answer.text.trim()); }, child: const Text('إرسال'))]);
}
