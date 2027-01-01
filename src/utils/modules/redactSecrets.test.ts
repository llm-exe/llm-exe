import { maskApiKeys, safeRequestUrl } from "./redactSecrets";

describe("maskApiKeys", () => {
  describe("JWT Bearer tokens", () => {
    it("should fully redact Bearer JWT tokens behind an Authorization label", () => {
      const log = "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
      const masked = maskApiKeys(log);
      // Header label triggers full redaction (stricter than prefix/suffix masking).
      expect(masked).toBe("Authorization: [redacted]");
    });

    it("should mask Bearer JWT tokens that appear without a label", () => {
      const log = "Got Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U from upstream";
      const masked = maskApiKeys(log);
      expect(masked).toContain("Bear");
      expect(masked).toContain("sR8U");
      expect(masked).toContain("*");
    });

    it("should mask Bearer tokens with non-JWT format (20+ chars)", () => {
      const log = "Bearer abcdef1234567890abcdef1234567890";
      const masked = maskApiKeys(log);
      // The entire Bearer token is captured
      expect(masked).toBe("Bear*******************************7890");
    });

    it("should handle multiple JWT tokens in the same string", () => {
      const log = "Token1: Bearer abc.def.ghi Token2: Bearer jkl.mno.pqr";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Token1: Bear**********.ghi Token2: Bear**********.pqr");
    });
  });

  describe("OpenAI API keys", () => {
    it("should mask OpenAI secret keys", () => {
      const log = "Using API key: sk-1234567890abcdefghijklmnopqrstuvwxyz";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Using API key: sk-1*******************************wxyz");
    });

    it("should mask OpenAI keys with varying lengths", () => {
      const log = "Key: sk-proj-abcdef1234567890abcdef1234567890abcdef1234567890";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Key: sk-proj-abcd****************************************7890");
    });
  });

  describe("AWS access keys", () => {
    it("should mask AWS access key IDs", () => {
      const log = "AWS Access Key: AKIAIOSFODNN7EXAMPLE";
      const masked = maskApiKeys(log);
      expect(masked).toBe("AWS Access Key: AKIA************MPLE");
    });

    it("should only mask valid AWS key format (AKIA + 16 uppercase alphanumeric)", () => {
      const log = "Invalid: AKIAlowercase123456 Valid: AKIAIOSFODNN7EXAMPLE";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Invalid: AKIAlowercase123456 Valid: AKIA************MPLE");
    });
  });

  describe("generic long strings", () => {
    it("should mask 32+ character alphanumeric strings", () => {
      // Use a non-secret-label prefix so we exercise the bare token mask path,
      // not the header-label full-redaction path.
      const log = "Hash: abcdef1234567890abcdef1234567890";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Hash: abcd************************7890");
    });

    it("should mask very long alphanumeric strings", () => {
      const log = "Bytes: " + "a".repeat(100);
      const masked = maskApiKeys(log);
      const result = masked.split(": ")[1];
      expect(result.startsWith("aaaa")).toBe(true);
      expect(result.endsWith("aaaa")).toBe(true);
      expect(result).toMatch(/^aaaa\*+aaaa$/);
      expect(result.length).toBe(100);
    });
  });

  describe("edge cases", () => {
    it("should not mask tokens with 8 or fewer characters", () => {
      const log = "Short: sk-1234 Bearer abc12345";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Short: sk-1234 Bearer abc12345");
    });

    it("should handle empty strings", () => {
      expect(maskApiKeys("")).toBe("");
    });

    it("should handle strings with no sensitive data", () => {
      const log = "This is a normal log message with no secrets";
      const masked = maskApiKeys(log);
      expect(masked).toBe(log);
    });

    it("should preserve word boundaries", () => {
      const log = "prefixsk-1234567890abcdefghijsuffix";
      const masked = maskApiKeys(log);
      expect(masked).toBe("prefixsk-1234567890abcdefghijsuffix"); // Not masked due to word boundary
    });

    it("should mask multiple different types of keys", () => {
      const log = "Bearer token123456789012345678901234567890 sk-openaikey123456789012345 AKIAIOSFODNN7EXAMPLE";
      const masked = maskApiKeys(log);
      expect(masked).toContain("Bear**********************************7890");
      expect(masked).toContain("sk-o*******************2345");
      expect(masked).toContain("AKIA************MPLE");
    });

    it("should handle special characters in the middle of text", () => {
      const log = 'Key="sk-1234567890abcdefghij", Token=Bearer abc.def.ghi';
      const masked = maskApiKeys(log);
      // sk-... gets prefix/suffix masked; Token=... gets fully redacted by
      // the header/query label pattern.
      expect(masked).toBe('Key="sk-1***************ghij", Token=[redacted]');
    });

    it("should handle newlines and multiline logs", () => {
      const log = `Line 1: sk-1234567890abcdefghij
Line 2: Bearer token.with.three.parts
Line 3: AKIAIOSFODNN7EXAMPLE`;
      const masked = maskApiKeys(log);
      expect(masked).toContain("sk-1***************ghij");
      expect(masked).toContain("Bear***************hree.parts");
      expect(masked).toContain("AKIA************MPLE");
    });
  });

  describe("problematic patterns", () => {
    it("should unfortunately mask legitimate long alphanumeric strings", () => {
      // This test demonstrates the overly broad pattern issue
      const log = "SHA256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
      const masked = maskApiKeys(log);
      // This shows the function masks SHA hashes, which is not ideal
      expect(masked).toBe("SHA256: e3b0********************************************************b855");
    });

    it("should unfortunately mask base64 encoded content", () => {
      // This test demonstrates another false positive
      const log = "Encoded: YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw";
      const masked = maskApiKeys(log);
      // Base64 strings often exceed 32 chars and get masked
      expect(masked).toBe("Encoded: YWJj****************************************ODkw");
    });

    it("should not mask strings with special characters breaking the alphanumeric pattern", () => {
      const log = "ID: abc-def-ghi-jkl-mno-pqr-stu-vwx-yz0-123-456-789";
      const masked = maskApiKeys(log);
      // Hyphens break the pattern, so this won't be masked
      expect(masked).toBe(log);
    });
  });

  describe("short match guard (line 13 branch)", () => {
    it("should not produce matches <= 8 characters with current regex patterns", () => {
      // The regex requires: Bearer + 20+ chars, sk- + 20+ chars,
      // AKIA + 16 chars, or 32+ alphanumeric chars.
      // All patterns produce matches > 8 chars, making the <= 8 guard
      // effectively unreachable dead code. This test documents that behavior.
      const shortInputs = [
        "sk-abc",
        "AKIA1234",
        "Bearer x",
        "abcd1234",
        "short",
      ];
      for (const input of shortInputs) {
        // None of these should be masked (they don't match the regex at all)
        expect(maskApiKeys(input)).toBe(input);
      }
    });
  });

  describe("real-world scenarios", () => {
    it("should fully redact API keys behind known JSON labels", () => {
      const log = JSON.stringify({
        headers: {
          Authorization: "Bearer sk-1234567890abcdefghijklmnop"
        },
        aws_key: "AKIAIOSFODNN7EXAMPLE"
      }, null, 2);
      const masked = maskApiKeys(log);
      // JSON-shaped fields with known secret labels are fully redacted.
      expect(masked).toContain('"Authorization": "[redacted]"');
      // Keys outside the label allowlist still benefit from token masking.
      expect(masked).toContain('"aws_key": "AKIA************MPLE"');
    });

    it("should fully redact tokens behind a query-string label", () => {
      const log = "https://api.example.com?token=sk-1234567890abcdefghijklmnop&other=value";
      const masked = maskApiKeys(log);
      expect(masked).toBe("https://api.example.com?token=[redacted]&other=value");
    });

    it("should mask tokens in error messages", () => {
      const log = "Error: Invalid token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.signature at line 42";
      const masked = maskApiKeys(log);
      expect(masked).toBe("Error: Invalid token Bear*****************************************************ture at line 42");
    });
  });

  describe("header- and query-style labels", () => {
    it("fully redacts Authorization headers", () => {
      const out = maskApiKeys(
        "Server returned 401\nAuthorization: Bearer sk-syntheticEchoedTokenAAAAAAAA"
      );
      expect(out).not.toContain("sk-syntheticEchoedTokenAAAAAAAA");
      expect(out).toContain("Authorization: [redacted]");
    });

    it("fully redacts Cookie and Set-Cookie headers", () => {
      const out = maskApiKeys("Cookie: session=syntheticCookieValueXYZ; Path=/");
      expect(out).not.toContain("syntheticCookieValueXYZ");
      expect(out).toContain("Cookie: [redacted]");
    });

    it("fully redacts x-amz-security-token in query strings", () => {
      const out = maskApiKeys(
        "GET /v1/x?x-amz-security-token=syntheticAwsQueryToken&safe=ok"
      );
      expect(out).not.toContain("syntheticAwsQueryToken");
      expect(out).toContain("safe=ok");
    });
  });

  describe("alternate auth schemes", () => {
    it("fully redacts Basic credentials", () => {
      const out = maskApiKeys("Basic c3ludGhldGljOnNlY3JldHBhc3N3b3Jk");
      expect(out).not.toContain("c3ludGhldGljOnNlY3JldHBhc3N3b3Jk");
      expect(out).toContain("Basic [redacted]");
    });

    it("fully redacts Digest credentials", () => {
      const out = maskApiKeys("Digest syntheticDigestCredentialXYZ");
      expect(out).not.toContain("syntheticDigestCredentialXYZ");
      expect(out).toContain("Digest [redacted]");
    });

    it("fully redacts AWS Sig v4 prefixes", () => {
      const out = maskApiKeys(
        "AWS4-HMAC-SHA256 Credential=AKIASYNTHETICKEYAAAA/20240101/us-east-1/s3/aws4_request"
      );
      expect(out).not.toContain("AKIASYNTHETICKEYAAAA");
    });
  });

  describe("provider-specific key shapes not caught by the legacy regex", () => {
    it("masks Anthropic sk-ant-* keys (dashes break the OpenAI sk- pattern)", () => {
      const out = maskApiKeys(
        "Key sk-ant-syntheticAnthropicTokenAAAA was rejected"
      );
      expect(out).not.toContain("sk-ant-syntheticAnthropicTokenAAAA");
    });

    it("masks Google AIza* keys", () => {
      const out = maskApiKeys(
        "AIzaSyntheticGoogleApiKeyAAAAAAAAAAAAAA rejected"
      );
      expect(out).not.toContain("AIzaSyntheticGoogleApiKeyAAAAAAAAAAAAAA");
    });
  });

  // x-api-key is the auth header Anthropic (and others) use, and providers
  // routinely echo request headers back inside JSON error bodies — which
  // apiRequest scrubs before storing in error context. These pin the two
  // working shapes and document the leaking one (issue #652).
  describe("x-api-key across shapes", () => {
    it("fully redacts x-api-key in the header/colon form", () => {
      const out = maskApiKeys("request header x-api-key: shhh-secret-value");
      expect(out).not.toContain("shhh-secret-value");
      expect(out).toBe("request header x-api-key: [redacted]");
    });

    it("fully redacts the api_key JSON field", () => {
      const out = maskApiKeys('{"api_key":"shhh-secret-value"}');
      expect(out).not.toContain("shhh-secret-value");
    });

    // FIXED (issue #652): the JSON pattern now lists `x-api-key` explicitly, so
    // the `x-` prefix no longer breaks the match and short secrets are redacted.
    it("fully redacts x-api-key in a JSON body", () => {
      const out = maskApiKeys('{"x-api-key":"shhh-secret-value"}');
      expect(out).not.toContain("shhh-secret-value");
      expect(out).toBe('{"x-api-key": "[redacted]"}');
    });
  });

  // Debug object args and provider error bodies reach maskApiKeys directly,
  // never safeRequestUrl, so URL userinfo inside arbitrary text must be caught
  // here too (issue #747).
  describe("URL userinfo inside arbitrary text", () => {
    it("redacts userinfo in a URL inside a JSON string and keeps the next field", () => {
      expect(
        maskApiKeys('{"baseUrl":"https://admin:hunter2@db.internal/v1","email":"a@b.com"}')
      ).toBe('{"baseUrl":"https://[redacted]@db.internal/v1","email":"a@b.com"}');
    });

    it("redacts userinfo in a URL inside a sentence", () => {
      expect(maskApiKeys("connect to postgres://svc:pw@db:5432/app failed")).toBe(
        "connect to postgres://[redacted]@db:5432/app failed"
      );
    });

    it("leaves email addresses, mailto: links and @ in paths alone", () => {
      const text =
        "mail bob@example.com or mailto:bob@example.com, see https://medium.com/@bob/post";
      expect(maskApiKeys(text)).toBe(text);
    });

    it("does not run past the end of a JSON string into a later @", () => {
      const json = '{"url":"https://api.example.com","email":"a@b.com"}';
      expect(maskApiKeys(json)).toBe(json);
    });
  });
});

describe("safeRequestUrl", () => {
  it("redacts Google-style ?key= query param", () => {
    const out = safeRequestUrl(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=AIzaSyntheticGoogleApiKeyAAAAAAAAAAAAAA"
    );
    expect(out).not.toContain("AIzaSyntheticGoogleApiKeyAAAAAAAAAAAAAA");
    expect(out).toContain("generativelanguage.googleapis.com");
    expect(out).toContain("gemini-pro:generateContent");
  });

  it("redacts common secret-bearing query keys (case-insensitive)", () => {
    const out = safeRequestUrl(
      "https://api.example.com/x?API_KEY=syntheticApiKeyValueXXX&Token=syntheticTokenValueXXX&safe=ok"
    );
    expect(out).not.toContain("syntheticApiKeyValueXXX");
    expect(out).not.toContain("syntheticTokenValueXXX");
    expect(out).toContain("safe=ok");
  });

  it("redacts AWS Sig v4 query auth parameters", () => {
    const out = safeRequestUrl(
      "https://bucket.s3.amazonaws.com/object?X-Amz-Signature=syntheticAwsSignatureXXX&X-Amz-Security-Token=syntheticAwsTokenXXX"
    );
    expect(out).not.toContain("syntheticAwsSignatureXXX");
    expect(out).not.toContain("syntheticAwsTokenXXX");
  });

  it("redacts OAuth-style access_token and refresh_token", () => {
    const out = safeRequestUrl(
      "https://api.example.com/x?access_token=syntheticOauthTokenXXX&refresh_token=syntheticRefreshXXX"
    );
    expect(out).not.toContain("syntheticOauthTokenXXX");
    expect(out).not.toContain("syntheticRefreshXXX");
  });

  it("leaves non-secret query parameters alone", () => {
    const out = safeRequestUrl(
      "https://api.example.com/x?model=gpt-4&page=2"
    );
    expect(out).toContain("model=gpt-4");
    expect(out).toContain("page=2");
  });

  it("runs redactSecrets on the path when URL parse succeeds", () => {
    // Even after URL parsing, a secret embedded in the path should still be
    // caught by the second-pass redactSecrets call.
    const out = safeRequestUrl(
      "https://api.example.com/sk-syntheticPathTokenAAAAAAAA/info"
    );
    expect(out).not.toContain("sk-syntheticPathTokenAAAAAAAA");
  });

  it("falls back to redactSecrets when URL parsing fails", () => {
    const out = safeRequestUrl(
      "not-a-url Bearer sk-syntheticFallbackTokenAAAAAAAA"
    );
    expect(out).not.toContain("sk-syntheticFallbackTokenAAAAAAAA");
  });

  it("returns empty/undefined inputs as-is", () => {
    expect(safeRequestUrl("")).toBe("");
    expect(safeRequestUrl(undefined as unknown as string)).toBe(undefined);
  });

  describe("URL userinfo credentials", () => {
    // Credentials in the userinfo component (https://user:pass@host) are never
    // useful in an error message or debug log, so the whole userinfo is
    // replaced with one marker, whether or not the string parses as a URL.
    // See: https://github.com/llm-exe/llm-exe/issues/747

    it("redacts a basic-auth password in the userinfo component", () => {
      const out = safeRequestUrl("https://admin:hunter2@api.example.com/v1/chat");
      expect(out).not.toContain("hunter2");
      expect(out).toContain("api.example.com");
    });

    it("redacts a short userinfo password on a non-default port", () => {
      const out = safeRequestUrl("http://svc:pw@localhost:1234/v1");
      expect(out).not.toContain(":pw@");
    });

    it("redacts a bare userinfo username with no password", () => {
      const out = safeRequestUrl("https://sometoken@api.example.com/v1");
      expect(out).not.toContain("sometoken");
    });

    it(
      "fully redacts userinfo rather than partially masking it",
      () => {
        // A token-shaped password is only *incidentally* caught by the generic
        // redactSecrets pass, which preserves a 4-char prefix and suffix. For a
        // credential that is never useful in a log, full redaction is correct.
        const out = safeRequestUrl(
          "https://admin:sk-syntheticUserinfoAAAAAAAAAAAA@api.example.com/v1"
        );
        expect(out).not.toContain("sk-s");
        expect(out).not.toContain("AAAA");
      }
    );

    it("replaces username and password with a single [redacted] marker", () => {
      expect(safeRequestUrl("https://admin:hunter2@api.example.com/v1/chat")).toBe(
        "https://[redacted]@api.example.com/v1/chat"
      );
      expect(safeRequestUrl("https://:hunter2@api.example.com/v1")).toBe(
        "https://[redacted]@api.example.com/v1"
      );
    });

    it("redacts up to the last @ when the password contains a raw @", () => {
      expect(safeRequestUrl("https://admin:p@ss@api.example.com/v1")).toBe(
        "https://[redacted]@api.example.com/v1"
      );
    });

    it("keeps the host when the username is a label word like password or token", () => {
      // The `password:` / `token:` label pattern would otherwise redact from
      // the colon to the end of the string, host and path included.
      expect(safeRequestUrl("https://password:hunter2@api.example.com/v1")).toBe(
        "https://[redacted]@api.example.com/v1"
      );
      expect(safeRequestUrl("https://token:hunter2@api.example.com/v1?page=2")).toBe(
        "https://[redacted]@api.example.com/v1?page=2"
      );
    });

    // `new URL` throws on these, so they take the redactSecrets fallback.
    it.each([
      ["a protocol-relative URL", "//admin:hunter2@api.example.com/v1", "//[redacted]@api.example.com/v1"],
      ["a URL with an invalid host", "https://admin:hunter2@bad host/v1", "https://[redacted]@bad host/v1"],
      ["a URL with a raw @ in the password and an invalid host", "https://admin:p@ss@bad host/v1", "https://[redacted]@bad host/v1"],
      [
        "a URL inside a log message",
        "Request to https://admin:hunter2@api.example.com/v1 failed",
        "Request to https://[redacted]@api.example.com/v1 failed",
      ],
    ])("redacts userinfo in %s that new URL cannot parse", (_label, input, expected) => {
      expect(() => new URL(input)).toThrow();
      expect(safeRequestUrl(input)).toBe(expected);
    });

    // --- Behavior that is correct today; pinned so a userinfo fix does not
    // regress the surrounding redaction or mangle ordinary URLs. ---

    it("still redacts secret query params when userinfo is present", () => {
      const out = safeRequestUrl(
        "https://admin:hunter2@api.example.com/v1?api_key=syntheticApiKeyValueXXX"
      );
      expect(out).not.toContain("syntheticApiKeyValueXXX");
      expect(out).toBe("https://[redacted]@api.example.com/v1?api_key=[redacted]");
    });

    it("fully redacts a long alphanumeric userinfo password the token mask also matches", () => {
      const out = safeRequestUrl(
        "https://admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@api.example.com/v1"
      );
      expect(out).toBe("https://[redacted]@api.example.com/v1");
    });

    it("leaves URLs without userinfo untouched", () => {
      const out = safeRequestUrl("https://api.example.com/v1/chat?model=gpt-4");
      expect(out).toContain("https://api.example.com/v1/chat");
      expect(out).toContain("model=gpt-4");
      expect(out).not.toContain("@");
    });

    it.each([
      "https://api.example.com/v1/chat?model=gpt-4",
      "http://localhost:11434/api/chat",
      "https://medium.com/@bob/post?ref=a@b.com",
      "https://api.example.com/a//b@c",
    ])("returns %s byte-for-byte when it has no userinfo", (url) => {
      expect(safeRequestUrl(url)).toBe(url);
    });
  });
});