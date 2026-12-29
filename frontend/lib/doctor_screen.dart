import 'dart:async';
import 'package:flutter/material.dart';

import 'api_client.dart';
import 'doctor_adapter.dart';
import 'doctor_details_screen.dart';
import 'format_utils.dart';
import 'app_image_helper.dart';
import 'responsive.dart';

class DoctorsScreen extends StatefulWidget {
  final String specialty;
  final String serviceType; // clinic | home | phone

  const DoctorsScreen({
    super.key,
    required this.specialty,
    this.serviceType = 'clinic',
  });

  @override
  State<DoctorsScreen> createState() => _DoctorsScreenState();
}

class _DoctorsScreenState extends State<DoctorsScreen> {
  final TextEditingController search = TextEditingController();
  String sort = 'rating';
  int page = 1;
  String searchText = '';
  Timer? _debounce;
  late Future<Map<String, dynamic>> doctorsFuture;

  @override
  void initState() {
    super.initState();
    doctorsFuture = fetchDoctors();
  }

  // Real server-side keyword search (requirement 8) — debounced so each
  // keystroke doesn't fire its own request.
  void onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      setState(() {
        searchText = value.trim();
        page = 1;
        doctorsFuture = fetchDoctors();
      });
    });
  }

  Future<Map<String, dynamic>> fetchDoctors() async {
    final result = await ApiClient.searchDoctors(
      specialty: widget.specialty,
      serviceType: widget.serviceType,
      q: searchText.isEmpty ? null : searchText,
      sort: sort, page: page,
    );
    return {...result, 'items': adaptDoctorList(result['items'] as List<dynamic>)};
  }

  String get serviceTitle {
    if (widget.serviceType == 'home') return 'زيارة منزلية';
    if (widget.serviceType == 'phone') return 'مكالمة دكتور';
    return 'زيارة العيادة';
  }

  IconData get serviceIcon {
    if (widget.serviceType == 'home') return Icons.home;
    if (widget.serviceType == 'phone') return Icons.phone_in_talk;
    return Icons.local_hospital;
  }

  @override
  void dispose() {
    _debounce?.cancel();
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: Colors.grey.shade100,
        appBar: AppBar(
          backgroundColor: Colors.blue,
          foregroundColor: Colors.white,
          centerTitle: true,
          title: Text('${widget.specialty} - $serviceTitle'),
        ),
        body: CenteredContent(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
                child: TextField(
                  controller: search,
                  onChanged: onSearchChanged,
                  decoration: InputDecoration(
                    hintText: 'ابحث باسم الدكتور',
                    prefixIcon: const Icon(Icons.search),
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: filtersSelector(),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: FutureBuilder<Map<String, dynamic>>(
                  future: doctorsFuture,
                  builder: (context, snapshot) {
                    if (snapshot.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator());
                    }

                    if (snapshot.hasError) {
                      return Center(
                        child: Text(
                          'تعذر تحميل قائمة الأطباء، تأكد من تشغيل الخادم (API)\n${snapshot.error}',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Colors.red.shade400),
                        ),
                      );
                    }

                    final doctors = (snapshot.data?['items'] as List<Map<String, dynamic>>?) ?? [];

                    if (doctors.isEmpty && page == 1) {
                      return Center(
                        child: Text(
                          'لا يوجد أطباء متاحين في هذا التخصص حالياً',
                          style: TextStyle(color: Colors.grey.shade600),
                        ),
                      );
                    }

                    return Column(children: [Expanded(child: ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: doctors.length,
                      itemBuilder: (context, index) {
                        final d = doctors[index];
                        return doctorCard(d);
                      },
                    )), Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      TextButton(onPressed: page > 1 ? () => changePage(-1) : null, child: const Text('السابق')),
                      Text('صفحة $page'),
                      TextButton(onPressed: snapshot.data?['hasNext'] == true ? () => changePage(1) : null, child: const Text('التالي')),
                    ])]);
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void changePage(int delta) {
    setState(() { page += delta; doctorsFuture = fetchDoctors(); });
  }

  Widget filtersSelector() {
    return DropdownButtonFormField<String>(
      initialValue: sort, isExpanded: true,
      decoration: const InputDecoration(labelText: 'ترتيب النتائج'),
      items: const [
        DropdownMenuItem(value: 'rating', child: Text('الأعلى تقييماً')),
        DropdownMenuItem(value: 'reviews', child: Text('الأكثر مراجعات')),
        DropdownMenuItem(value: 'name', child: Text('الاسم تصاعدياً')),
        DropdownMenuItem(value: 'name-desc', child: Text('الاسم تنازلياً')),
      ],
      onChanged: (value) { if (value != null) setState(() { sort = value; page = 1; doctorsFuture = fetchDoctors(); }); },
    );
  }

  Widget doctorCard(Map<String, dynamic> doctor) {
    final name = (doctor['name'] ?? doctor['fullName'] ?? 'دكتور').toString();
    final specialty = (doctor['mainSpecialty'] ?? widget.specialty).toString();
    final sub = (doctor['subSpecialties'] ?? '').toString();
    final location =
        (doctor['fullAddress'] ?? doctor['address'] ?? 'لم يتم تحديد العنوان')
            .toString();
    final img = (doctor['personalImage'] ?? '').toString();
    final rating = ((doctor['ratingAvg'] ?? 0) as num).toDouble();
    final ratingCount = ((doctor['ratingCount'] ?? 0) as num).toInt();
    final price = FormatUtils.servicePrice(doctor, widget.serviceType);

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => DoctorDetailsScreen(
              doctor: doctor,
              serviceType: widget.serviceType,
            ),
          ),
        );
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [
            BoxShadow(
                color: Colors.black.withOpacity(.04),
                blurRadius: 8,
                offset: const Offset(0, 3)),
          ],
        ),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.grey.withOpacity(0.25),
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(18)),
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 32,
                    backgroundColor: Colors.blue.shade100,
                    backgroundImage: AppImageHelper.provider(img),
                    child: AppImageHelper.provider(img) == null
                        ? const Icon(Icons.person, color: Colors.blue, size: 34)
                        : null,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name,
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 17)),
                          const SizedBox(height: 4),
                          Text(specialty,
                              style: const TextStyle(color: Colors.black54)),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              const Icon(Icons.star,
                                  color: Colors.orange, size: 18),
                              const SizedBox(width: 4),
                              Text(rating == 0
                                  ? '-  ·  $ratingCount تقييم'
                                  : '${rating.toStringAsFixed(1)}  ·  $ratingCount تقييم'),
                            ],
                          ),
                        ]),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(children: [
                info(Icons.medical_services,
                    sub.isEmpty ? 'لا توجد تخصصات فرعية' : sub),
                const SizedBox(height: 8),
                if (widget.serviceType == 'clinic') ...[
                  info(Icons.location_on, location),
                  const SizedBox(height: 8),
                ],
                info(Icons.payments, '$price شيكل'),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: ElevatedButton(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                            builder: (_) => DoctorDetailsScreen(
                                doctor: doctor,
                                serviceType: widget.serviceType)),
                      );
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.blue,
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text('احجز',
                        style: TextStyle(color: Colors.white)),
                  ),
                ),
              ]),
            ),
          ],
        ),
      ),
    );
  }

  Widget info(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, color: Colors.blue, size: 18),
        const SizedBox(width: 6),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 13))),
      ],
    );
  }
}
