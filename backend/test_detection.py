import unittest
from detection import detect_phone


class PhoneDetectionTests(unittest.TestCase):
    def test_phone_formats(self):
        cases = [
        "912345678",
        "91 234 56 78",
        "21 234 56 78",
        "213456789",
        "912-345-678",
        "912.345.678",
        "912   345   678",
        "(+351) 912 345 678",
        "+351912345678",
        "00351 912 345 678",
        "351912345678",
        "+44 7700 900123",
        "07700 900123",
        "(202) 555-0142",
        "+1 (202) 555-0142",
        "+33 1 23 45 67 89",
        "+55 (11) 91234-5678",
        "telefone: 912345678, obrigado",
        "912 345 678"
]
        for number in cases:
            with self.subTest(number=number):
                self.assertTrue(detect_phone(number))

    def test_non_phone_formats(self):
        cases = [
        "٩١٢٣٤٥٦٧٨",
        "192.168.100.100",
        "255.255.255.255",
        "2026-12-04",
        "12345",
        "Olá 25 pessoas",
        "versão 2.3.4"
]
        for value in cases:
            with self.subTest(value=value):
                self.assertFalse(detect_phone(value))


if __name__ == "__main__":
    unittest.main()
