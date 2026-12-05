import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';

// 실제 어댑터가 쓰는 비밀값 키에 붙인다. `<NAME>_ADAPTER=real`인데 값이 비면 loadEnv가 시작을 거부한다.
// fake일 때는 검사하지 않아서 개발·테스트는 비밀값 없이 뜬다.
// 메시지에는 키 이름만 적는다(값을 적으면 비밀값이 로그에 남는다).
export function RequiredWhenReal(adapterKey: string): PropertyDecorator {
  return (target, propertyKey) => {
    const key = String(propertyKey);
    const message = `${key}는 ${adapterKey}=real일 때 필요해요.`;
    ValidateIf((env: Record<string, unknown>) => env[adapterKey] === 'real')(
      target,
      propertyKey,
    );
    IsString({ message })(target, propertyKey);
    IsNotEmpty({ message })(target, propertyKey);
  };
}
