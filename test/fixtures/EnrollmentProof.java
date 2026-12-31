import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

class EnrollmentProof {
  public static void main(String[] args) throws Exception {
    var generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    var pair = generator.generateKeyPair();
    var signature = Signature.getInstance("SHA256withECDSA");
    signature.initSign(pair.getPrivate());
    signature.update(Base64.getUrlDecoder().decode(args[0]));
    var encoder = Base64.getUrlEncoder().withoutPadding();
    System.out.println(encoder.encodeToString(pair.getPublic().getEncoded()));
    System.out.println(encoder.encodeToString(signature.sign()));
  }
}
